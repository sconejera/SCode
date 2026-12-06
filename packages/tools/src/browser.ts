import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { Json, JsonObject, Tool, ToolContext, ToolResult } from "../../core/src/contracts.ts";
import { runPiped } from "../../platform/src/process.ts";
import { replaceFile } from "./filesystem.ts";

type ObjectValue = JsonObject;
type Reply = { resolve: (value: ObjectValue) => void; reject: (reason: Error) => void };

function object(value: Json | undefined): ObjectValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Respuesta CDP no válida.");
  return value;
}

function field(value: Json | undefined, label: string): string {
  if (typeof value !== "string") throw new Error("Se requiere el texto " + label + ".");
  return value;
}

function httpUrl(value: string): URL {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("El navegador admite páginas HTTP(S) sin credenciales en la URL.");
  }
  return url;
}

function publicUrl(value: Json | undefined): string {
  try {
    const url = httpUrl(field(value, "url"));
    return url.origin + url.pathname;
  } catch {
    return "";
  }
}

function chromiumExecutable(configured?: string): string {
  if (configured) {
    if (!isAbsolute(configured) || !existsSync(configured)) throw new Error("El Chromium configurado debe ser un ejecutable local en una ruta absoluta.");
    return configured;
  }
  const candidates = process.platform === "win32"
    ? ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].flatMap((name) => {
      const directory = process.env[name];
      return directory ? [
        join(directory, "Google", "Chrome", "Application", "chrome.exe"),
        join(directory, "Microsoft", "Edge", "Application", "msedge.exe"),
      ] : [];
    })
    : process.platform === "darwin"
      ? ["/Applications", join(homedir(), "Applications")].flatMap((directory) =>
        ["Google Chrome", "Chromium", "Microsoft Edge"].map((name) => join(directory, name + ".app", "Contents", "MacOS", name)))
      : ["chromium", "chromium-browser", "google-chrome", "microsoft-edge"].flatMap((name) => Bun.which(name) ?? []);
  const found = candidates.find((candidate) => isAbsolute(candidate) && existsSync(candidate));
  if (!found) throw new Error("Instala un navegador Chromium visible o configura SCODE_CHROMIUM.");
  return found;
}

class Cdp {
  #nextId = 0;
  #pending = new Map<number, Reply>();
  #socket: WebSocket;
  #ready: Promise<void>;
  #logs: ObjectValue[] = [];
  #loaded = new Set<string>();

  constructor(url: string) {
    const socket = this.#socket = new WebSocket(url);
    this.#ready = new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("No se pudo conectar a Chromium.")), { once: true });
      socket.addEventListener("close", () => reject(new Error("Chromium cerró la conexión.")), { once: true });
    });
    socket.addEventListener("message", ({ data }) => {
      if (typeof data !== "string" || data.length > 4_000_000) {
        this.close();
        return;
      }
      try {
        const message = object(JSON.parse(data) as Json);
        if (typeof message.id === "number") {
          const pending = this.#pending.get(message.id);
          if (message.error) pending?.reject(new Error("Chromium rechazó la operación CDP."));
          else pending?.resolve(object(message.result ?? {}));
          return;
        }
        const params = object(message.params ?? {});
        if (message.method === "Page.lifecycleEvent" && params.name === "load" && typeof params.loaderId === "string") {
          this.#loaded.add(params.loaderId);
          if (this.#loaded.size > 100) this.#loaded.delete(this.#loaded.values().next().value!);
        }
        if (message.method === "Network.responseReceived") {
          const response = object(params.response);
          this.#record({ tab: message.sessionId ?? null, type: "response", url: publicUrl(response.url), status: response.status ?? null });
        }
        if (message.method === "Runtime.consoleAPICalled" && Array.isArray(params.args)) {
          const values = params.args.map((argument) => {
            const item = object(argument);
            return typeof item.value === "string" ? item.value : String(item.type ?? "");
          }).join(" ");
          this.#record({ tab: message.sessionId ?? null, type: "console", level: params.type ?? null, message: values.slice(0, 1000) });
        }
      } catch {
        // Ignore unknown events introduced by newer Chromium versions.
      }
    });
    socket.addEventListener("close", () => {
      for (const pending of this.#pending.values()) pending.reject(new Error("Chromium cerró la conexión."));
    });
  }

  #record(event: ObjectValue): void {
    this.#logs.push(event);
    if (this.#logs.length > 40) this.#logs.shift();
  }

  logs(sessionId: string): Json {
    return this.#logs.filter((event) => event.tab === sessionId);
  }

  loaded(loaderId: string): boolean {
    return this.#loaded.has(loaderId);
  }

  async send(method: string, params: ObjectValue, signal: AbortSignal, sessionId?: string): Promise<ObjectValue> {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(7_500)]);
    let id: number | undefined;
    const result = Promise.withResolvers<ObjectValue>();
    const abort = () => result.reject(new Error("Expiró o se canceló la operación " + method + "."));
    deadline.addEventListener("abort", abort, { once: true });
    if (deadline.aborted) abort();
    try {
      void this.#ready.then(() => {
        if (deadline.aborted) return;
        id = ++this.#nextId;
        this.#pending.set(id, result);
        this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
      }).catch(result.reject);
      return await result.promise;
    } finally {
      deadline.removeEventListener("abort", abort);
      if (id !== undefined) this.#pending.delete(id);
    }
  }

  close(): void {
    this.#socket.close();
  }
}

type BrowserProcess = { profile: string; child: Promise<Awaited<ReturnType<typeof runPiped>> | null>; stop: AbortController };
type Page = { id: string; sessionId: string };

export function createBrowserTools(executable = process.env.SCODE_CHROMIUM) {
  let processHandle: BrowserProcess | undefined;
  let cdp: Cdp | undefined;
  let page: Page | undefined;
  let paused = false;
  let queue = Promise.resolve();

  async function close() {
    cdp?.close();
    cdp = undefined;
    page = undefined;
    paused = false;
    const handle = processHandle;
    processHandle = undefined;
    if (!handle) return;
    handle.stop.abort();
    const result = await handle.child;
    if (result === null || (result.exitCode !== null && result.termination !== "failed")) {
      rmSync(handle.profile, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  async function start(context: ToolContext) {
    if (cdp) return cdp;
    const chromium = chromiumExecutable(executable);
    const profile = mkdtempSync(join(tmpdir(), "scode-browser-"));
    const stop = new AbortController();
    let exited = false;
    const env = Object.fromEntries(["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS",
      "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"].flatMap((key) => {
      const value = process.env[key];
      return value ? [[key, value]] : [];
    }));
    processHandle = { profile, stop, child: runPiped({
      argv: [chromium, "--user-data-dir=" + profile, "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
        "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync", "about:blank"],
      cwd: context.root, signal: stop.signal, timeoutMs: 3_600_000, maxOutputBytes: 2_000_000, env,
    }).catch(() => null).finally(() => { exited = true; }) };
    const deadline = AbortSignal.any([context.signal, AbortSignal.timeout(12_000)]);
    try {
      const descriptor = Bun.file(join(profile, "DevToolsActivePort"));
      while (!exited) {
        deadline.throwIfAborted();
        if (await descriptor.exists()) {
          const [port, path] = (await descriptor.text()).trim().split(/\r?\n/u);
          if (port && /^[1-9]\d{0,4}$/u.test(port) && Number(port) <= 65535
            && path && /^\/devtools\/browser\/[a-f0-9-]+$/iu.test(path)) {
            const connection = cdp = new Cdp("ws://127.0.0.1:" + port + path);
            await connection.send("Browser.getVersion", {}, deadline);
            await connection.send("Browser.setDownloadBehavior", { behavior: "deny" }, deadline);
            return connection;
          }
        }
        await Bun.sleep(75);
      }
      throw new Error("Chromium terminó durante el inicio. Comprueba que el entorno gráfico esté disponible.");
    } catch (error) {
      await close();
      throw error;
    }
  }

  async function select(connection: Cdp, targetId: string, signal: AbortSignal) {
    const target = object((await connection.send("Target.getTargetInfo", { targetId }, signal)).targetInfo);
    if (target.type !== "page") throw new Error("El destino no es una pestaña.");
    if (target.url !== "about:blank") httpUrl(field(target.url, "url"));
    await connection.send("Target.activateTarget", { targetId }, signal);
    const { sessionId } = await connection.send("Target.attachToTarget", { targetId, flatten: true }, signal);
    const next = { id: targetId, sessionId: field(sessionId, "sessionId") };
    const previous = page;
    page = next;
    if (previous) await connection.send("Target.detachFromTarget", { sessionId: previous.sessionId }, signal).catch(() => {});
    await Promise.all([
      connection.send("Page.enable", {}, signal, next.sessionId),
      connection.send("Runtime.enable", {}, signal, next.sessionId),
      connection.send("Network.enable", {}, signal, next.sessionId),
    ]);
    await connection.send("Page.setLifecycleEventsEnabled", { enabled: true }, signal, next.sessionId);
    return next;
  }

  async function act(args: JsonObject, context: ToolContext): Promise<ToolResult> {
    const signal = context.signal;
    signal.throwIfAborted();
    const action = field(args.action, "action");
    if (action === "close") {
      await close();
      return { ok: true, output: { closed: true } };
    }
    if (paused) throw new Error("El navegador está pausado. El usuario puede continuar la sesión.");
    if (action === "pause") {
      paused = true;
      return { ok: true, output: { paused: true } };
    }
    if (action === "open") {
      const url = args.url === undefined ? "about:blank" : httpUrl(field(args.url, "url")).href;
      const connection = await start(context);
      const created = await connection.send("Target.createTarget", { url: "about:blank" }, signal);
      await select(connection, field(created.targetId, "targetId"), signal);
      return url === "about:blank" ? { ok: true, output: { targetId: page!.id, url, headed: true } }
        : await act({ action: "navigate", url }, context);
    }
    const connection = cdp;
    if (!connection) throw new Error("Abre el navegador antes de usarlo.");
    if (action === "tabs") {
      const { targetInfos } = await connection.send("Target.getTargets", {}, signal);
      const tabs = (Array.isArray(targetInfos) ? targetInfos : []).map(object).filter((target) => target.type === "page")
        .slice(0, 100).map((target) => ({ targetId: target.targetId ?? null, title: String(target.title ?? "").slice(0, 500), url: publicUrl(target.url) }));
      return { ok: true, output: { tabs, selected: page?.id ?? null } };
    }
    if (action === "select" || action === "close_tab") {
      const id = field(args.targetId, "targetId");
      if (action === "select") await select(connection, id, signal);
      else {
        await connection.send("Target.closeTarget", { targetId: id }, signal);
        if (page?.id === id) page = undefined;
      }
      return { ok: true, output: { targetId: id } };
    }
    const active = page;
    if (!active) throw new Error("Selecciona una pestaña.");
    const target = object((await connection.send("Target.getTargetInfo", { targetId: active.id }, signal)).targetInfo);
    if (target.url !== "about:blank") httpUrl(field(target.url, "url"));
    const send = (method: string, params: ObjectValue = {}) => connection.send(method, params, signal, active.sessionId);
    if (action === "navigate") {
      const url = httpUrl(field(args.url, "url")).href;
      const loaded = await send("Page.navigate", { url });
      if (loaded.errorText || loaded.isDownload === true) {
        return { ok: false, output: { error: String(loaded.errorText ?? "La URL inició una descarga.") } };
      }
      const loaderId = loaded.loaderId;
      const deadline = performance.now() + 5_000;
      while (typeof loaderId === "string" && !connection.loaded(loaderId) && performance.now() < deadline) {
        signal.throwIfAborted();
        await Bun.sleep(50);
      }
      const next = object((await connection.send("Target.getTargetInfo", { targetId: active.id }, signal)).targetInfo);
      return { ok: true, output: { url: publicUrl(next.url), targetId: active.id, headed: true,
        loaded: typeof loaderId !== "string" || connection.loaded(loaderId) } };
    }
    if (action === "logs") return { ok: true, output: connection.logs(active.sessionId) };
    if (action === "screenshot") {
      const path = field(args.path, "path");
      const capture = await send("Page.captureScreenshot", { format: "jpeg", quality: 80, captureBeyondViewport: false });
      const entry = replaceFile(context.root, path, null, Buffer.from(field(capture.data, "screenshot"), "base64"), context.checkpoint);
      return { ok: true, output: { path: entry.path, sha256: entry.afterHash, mimeType: "image/jpeg" } };
    }
    const selector = args.selector === undefined ? "body" : field(args.selector, "selector");
    if (action === "inspect" || action === "assert_text") {
      // Evaluates only a fixed, bounded inspection expression in the selected tab.
      const expression = "(() => {const n=document.querySelector(" + JSON.stringify(selector) + ");if(!n)return null;"
        + "const s=getComputedStyle(n);return {title:document.title.slice(0,500),text:(n.innerText||'').slice(0,15000),"
        + "html:n.outerHTML.slice(0,15000),css:{display:s.display,color:s.color,fontSize:s.fontSize,visibility:s.visibility},"
        + "scripts:[...document.scripts].slice(0,25).map(s=>s.src||'[inline]')};})()";
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, timeout: 2_000 });
      if (result.exceptionDetails) throw new Error("No se pudo inspeccionar el selector.");
      const value = object(result.result).value;
      if (value === null || value === undefined) return { ok: false, output: { selector, error: "Elemento no encontrado." } };
      const inspected = object(value);
      if (Array.isArray(inspected.scripts)) inspected.scripts = inspected.scripts.map((url) => url === "[inline]" ? url : publicUrl(url));
      if (action === "inspect") return { ok: true, output: inspected };
      const text = field(inspected.text, "texto inspeccionado");
      const matches = text.includes(field(args.text, "texto esperado"));
      return { ok: matches, output: { selector, matches, text } };
    }
    if (action === "scroll") {
      await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 20, y: 20, deltaX: 0, deltaY: args.deltaY ?? 500 });
      return { ok: true, output: { scrolled: true } };
    }
    if (action !== "click" && action !== "type") throw new Error("Acción de navegador no reconocida.");
    const root = object((await send("DOM.getDocument", { depth: 0 })).root);
    const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId ?? 0, selector });
    if (typeof nodeId !== "number" || nodeId === 0) throw new Error("Elemento no encontrado.");
    const node = object((await send("DOM.describeNode", { nodeId })).node);
    if (Array.isArray(node.attributes)) {
      for (let i = 0; i < node.attributes.length; i += 2) {
        if (node.attributes[i] === "type" && ["password", "file"].includes(String(node.attributes[i + 1]).toLowerCase())) {
          throw new Error("Pausa para que el usuario gestione autenticación o archivos manualmente.");
        }
      }
    }
    await send("DOM.scrollIntoViewIfNeeded", { nodeId });
    const { quads } = await send("DOM.getContentQuads", { nodeId });
    const quad = Array.isArray(quads) ? quads[0] : undefined;
    if (!Array.isArray(quad) || quad.length !== 8 || !quad.every((value) => typeof value === "number")) {
      throw new Error("El elemento no está visible.");
    }
    const x = (quad[0]! + quad[2]! + quad[4]! + quad[6]!) / 4;
    const y = (quad[1]! + quad[3]! + quad[5]! + quad[7]!) / 4;
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    if (action === "type") await send("Input.insertText", { text: field(args.text, "text") });
    return { ok: true, output: { selector, action } };
  }

  const tool: Tool = {
    name: "browser", effect: "network",
    description: "Controla un Chromium visible y aislado para pruebas. Abre y selecciona pestañas, navega, inspecciona, interactúa y guarda capturas JPEG. Pausa para login o CAPTCHA manual.",
    schema: {
      type: "object", required: ["action"], additionalProperties: false,
      properties: {
        action: { enum: ["open", "close", "pause", "tabs", "select", "close_tab", "navigate", "inspect", "assert_text", "logs", "click", "type", "scroll", "screenshot"] },
        url: { type: "string", maxLength: 2048 }, targetId: { type: "string", maxLength: 128 },
        selector: { type: "string", maxLength: 1000 }, text: { type: "string", maxLength: 4000 },
        path: { type: "string", maxLength: 1024 }, deltaY: { type: "number", minimum: -3000, maximum: 3000 },
      },
    },
    run(args, context) {
      const result = queue.then(() => act(args, context));
      queue = result.then(() => {}, () => {});
      return result;
    },
  };
  return { tools: [tool], close, resume() { paused = false; } };
}
