import { dirname, join, resolve } from "node:path";
import { isObject, type Json, type JsonObject, type Tool } from "../../core/src/contracts.ts";
import { windowsJobArgument } from "../../platform/src/process.ts";

interface McpConfigBase { name: string; protocolVersion?: "2026-07-28" | "2025-11-25" | "2025-06-18" | "2025-03-26"; timeoutMs?: number }
export type McpConfig =
  | (McpConfigBase & { transport: "http"; url: string; tokenEnv?: string })
  | (McpConfigBase & { transport: "stdio"; argv: readonly [string, ...string[]]; envNames?: readonly string[] });
export interface McpConnection {
  name: string;
  version: string;
  tools(): Promise<Tool[]>;
  close(): Promise<void>;
}
interface RpcMessage extends JsonObject {
  jsonrpc: "2.0";
  method: string;
  params: JsonObject;
}
interface Transport {
  send(message: RpcMessage, signal: AbortSignal, headers?: Readonly<Record<string, string>>): Promise<unknown>;
  setVersion(version: string): void;
  close(): Promise<void>;
}

const maxMessage = 2 * 1024 * 1024;
const supported = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"];
const modern = "2026-07-28";
const clientInfo = { name: "SCode", version: "0.1" };

export function trustedEndpoint(value: string): URL {
  const url = new URL(value);
  if (url.username || url.password || url.hash || (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
    throw new Error("Se requiere HTTPS o una dirección loopback HTTP sin credenciales en la URL.");
  }
  return url;
}

export async function limitedText(response: Response, maximum: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const text: string[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) return text.join("") + decoder.decode();
      if ((bytes += item.value.byteLength) > maximum) throw new Error("El tamaño de respuesta excede el límite.");
      text.push(decoder.decode(item.value, { stream: true }));
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

class RpcError extends Error {
  constructor(readonly code: number, readonly data?: Json) { super("El servidor MCP devolvió el error " + code + "."); }
}

function headerValue(value: string): string {
  return /^[\t -~]*$/.test(value) && value.trim() === value && !/^=\?base64\?.*\?=$/.test(value)
    ? value : "=?base64?" + Buffer.from(value).toString("base64") + "?=";
}

async function httpResponse(response: Response, id: Json): Promise<unknown> {
  if (!response.headers.get("content-type")?.toLowerCase().includes("text/event-stream")) {
    const raw = await limitedText(response, maxMessage);
    try { return JSON.parse(raw) as unknown; } catch { throw new Error("Respuesta MCP HTTP " + response.status + " sin un mensaje JSON válido."); }
  }
  if (!response.body) throw new Error("El servidor MCP no devolvió el flujo esperado.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let bytes = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      if ((bytes += next.value.length) > maxMessage) throw new Error("Flujo MCP por encima del límite.");
      buffer += decoder.decode(next.value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).replace(/^ /, "")).join("\n");
        if (!data) continue;
        const object: unknown = JSON.parse(data);
        if (isObject(object) && object.id === id) return object;
        if (isObject(object) && object.id !== undefined && typeof object.method === "string") {
          throw new Error("El servidor requiere una capacidad interactiva MCP que no está habilitada.");
        }
      }
    }
    throw new Error("El flujo MCP se cerró antes de responder.");
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function openHttp(config: Extract<McpConfig, { transport: "http" }>): Transport {
  const url = trustedEndpoint(config.url);
  const baseHeaders = new Headers({ "content-type": "application/json", accept: "application/json, text/event-stream" });
  if (config.tokenEnv) {
    if (!/^[a-zA-Z_][\w]*$/.test(config.tokenEnv)) throw new Error("Referencia de credencial MCP inválida.");
    const token = process.env[config.tokenEnv];
    if (!token) throw new Error("Falta la credencial del servidor MCP.");
    baseHeaders.set("authorization", "Bearer " + token);
  }
  let version: string | undefined;
  let session: string | undefined;
  const headersFor = () => {
    const headers = new Headers(baseHeaders);
    if (version) headers.set("mcp-protocol-version", version);
    if (session) headers.set("mcp-session-id", session);
    return headers;
  };
  return {
    setVersion(value) { version = value; },
    async send(message, signal, extra) {
      const headers = headersFor();
      if (version === modern) {
        headers.set("mcp-method", message.method);
        if (typeof message.params.name === "string") headers.set("mcp-name", headerValue(message.params.name));
        if (typeof message.params.uri === "string") headers.set("mcp-name", headerValue(message.params.uri));
        for (const [name, value] of Object.entries(extra ?? {})) headers.set(name, value);
      }
      const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(message), signal, redirect: "error" });
      if (response.status === 401 || response.status === 403) {
        void response.body?.cancel().catch(() => {});
        throw new Error("El servidor MCP rechazó la autorización (HTTP " + response.status + ").");
      }
      if (message.method === "initialize" && response.ok) session = response.headers.get("mcp-session-id") ?? undefined;
      if (message.id === undefined && response.ok) {
        void response.body?.cancel().catch(() => {});
        return;
      }
      return httpResponse(response, message.id ?? null);
    },
    async close() {
      if (!session) return;
      try {
        const response = await fetch(url, { method: "DELETE", headers: headersFor(), signal: AbortSignal.timeout(1500), redirect: "error" });
        void response.body?.cancel().catch(() => {});
        if (!response.ok && response.status !== 405 && response.status !== 404) throw new Error("El servidor MCP no confirmó el cierre.");
      } finally {
        session = undefined;
      }
    },
  };
}

function openStdio(config: Extract<McpConfig, { transport: "stdio" }>, root: string): Transport {
  if (!Array.isArray(config.argv) || !config.argv[0] || config.argv.some((arg) => typeof arg !== "string" || arg.includes("\0"))) throw new Error("Comando MCP inválido.");
  const env: Record<string, string> = {};
  const base = ["PATH", "SystemRoot", "WINDIR", "TMP", "TEMP", "TMPDIR", "LANG"];
  for (const name of [...base, ...(config.envNames ?? [])]) {
    if (!/^[a-zA-Z_][\w]*$/.test(name) || /^(BUN_OPTIONS|BUN_BE_BUN)$/i.test(name)) throw new Error("Variable de entorno MCP inválida.");
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  let argv = [...config.argv];
  let cwd = root;
  if (process.platform === "win32") {
    const launcher = Bun.isStandaloneExecutable ? [process.execPath, windowsJobArgument]
      : [process.execPath, "--no-env-file", join(import.meta.dir, "../../platform/src/windows-job.ts")];
    env.SystemRoot = process.env.SystemRoot ?? "C:\\Windows";
    argv = [...launcher, resolve(root), ...argv];
    cwd = Bun.isStandaloneExecutable ? dirname(process.execPath) : import.meta.dir;
  }
  const child = Bun.spawn(argv, { cwd, env, stdin: "pipe", stdout: "pipe", stderr: "ignore", detached: process.platform !== "win32" });
  const pending = new Map<Json, ReturnType<typeof Promise.withResolvers<unknown>>>();
  const input = child.stdout.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let closed = false;
  function fail(error: Error) {
    for (const item of pending.values()) item.reject(error);
    pending.clear();
  }
  async function close() {
    if (closed) return;
    closed = true;
    fail(new Error("Conexión MCP cerrada."));
    void input.cancel().catch(() => {});
    try { child.stdin.end(); } catch { /* The server may already have exited. */ }
    try {
      if (process.platform === "win32") child.kill("SIGKILL");
      else process.kill(-child.pid, "SIGKILL");
    } catch { /* The job or process group may already have exited. */ }
    child.unref();
  }
  async function receive() {
    let buffer = "";
    try {
      for (;;) {
        const item = await input.read();
        if (item.done) break;
        buffer += decoder.decode(item.value, { stream: true });
        if (buffer.length > maxMessage) throw new Error("Mensaje MCP stdio por encima del límite.");
        let ending: number;
        while ((ending = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, ending).trim();
          buffer = buffer.slice(ending + 1);
          if (!line) continue;
          const message: unknown = JSON.parse(line);
          if (!isObject(message) || message.jsonrpc !== "2.0") throw new Error("Mensaje MCP stdio inválido.");
          if (typeof message.method === "string" && message.id !== undefined) {
            const pong = message.method === "ping" ? { result: {} } : { error: { code: -32601, message: "Client method unavailable" } };
            child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, ...pong }) + "\n");
            await child.stdin.flush();
          } else if (message.id !== undefined) pending.get(message.id)?.resolve(message);
        }
      }
    } catch {
      fail(new Error("No se pudo leer el flujo MCP stdio."));
    } finally {
      await close();
      input.releaseLock();
    }
  }
  void receive().catch(() => {});
  void child.exited.then(close, close).catch(() => {});
  return {
    setVersion() {},
    async send(message, signal) {
      signal.throwIfAborted();
      if (closed) throw new Error("Conexión MCP stdio cerrada.");
      const id = message.id;
      const waiter = Promise.withResolvers<unknown>();
      void waiter.promise.catch(() => {});
      const cancel = () => waiter.reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      if (id !== undefined) pending.set(id, waiter);
      try {
        const row = JSON.stringify(message) + "\n";
        if (Buffer.byteLength(row) > maxMessage) throw new Error("Petición MCP stdio por encima del límite.");
        child.stdin.write(row);
        void Promise.resolve(child.stdin.flush()).then(() => {
          if (id === undefined) waiter.resolve(undefined);
        }, (error: unknown) => waiter.reject(error));
        return await waiter.promise;
      } finally {
        signal.removeEventListener("abort", cancel);
        if (id !== undefined) pending.delete(id);
      }
    },
    close,
  };
}

function headerFields(schema: JsonObject): { name: string; path: string[] }[] {
  const fields: { name: string; path: string[] }[] = [];
  const names = new Set<string>();
  const visit = (shape: JsonObject, path: string[]) => {
    if (path.length > 16) throw new Error("Esquema de cabecera demasiado profundo.");
    if (!isObject(shape.properties)) return;
    for (const [name, child] of Object.entries(shape.properties)) {
      if (!isObject(child)) continue;
      const fieldPath = [...path, name];
      const header = child["x-mcp-header"];
      if (header !== undefined) {
        if (typeof header !== "string" || !/^[!#$%&'*+.^_\x60|~A-Za-z0-9-]{1,64}$/.test(header) ||
          (child.type !== "string" && child.type !== "boolean" && child.type !== "integer")) throw new Error("Metadatos de cabecera MCP inválidos.");
        const key = "mcp-param-" + header.toLowerCase();
        if (names.has(key)) throw new Error("Cabecera MCP duplicada.");
        names.add(key);
        fields.push({ name: key, path: fieldPath });
      }
      visit(child, fieldPath);
    }
  };
  visit(schema, []);
  return fields;
}

function parameterHeaders(fields: ReturnType<typeof headerFields>, args: JsonObject): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const { name, path } of fields) {
    const value = path.reduce<Json | undefined>((current, key) => isObject(current) && Object.hasOwn(current, key) ? current[key] : undefined, args);
    if (value === null || value === undefined) continue;
    if (typeof value !== "string" && typeof value !== "boolean" && !Number.isSafeInteger(value)) throw new Error("Parámetro de cabecera MCP inválido.");
    headers[name] = headerValue(String(value));
  }
  return headers;
}

export async function connectMcp(config: McpConfig, options: { authorized: boolean; root: string; signal?: AbortSignal }): Promise<McpConnection> {
  if (!options.authorized) throw new Error("La conexión MCP requiere autorización.");
  options.signal?.throwIfAborted();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,30}$/.test(config.name)) throw new Error("Nombre de servidor MCP inválido.");
  const timeout = config.timeoutMs ?? 15000;
  if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 120000) throw new Error("Timeout MCP inválido.");
  const transport = config.transport === "http" ? openHttp(config) : openStdio(config, options.root);
  const closing = new AbortController();
  let version = config.protocolVersion ?? "2025-11-25";
  let cursor = 0;
  const request = async (method: string, params: JsonObject = {}, signal?: AbortSignal, notice = false, headers?: Record<string, string>) => {
    const combined = AbortSignal.any([closing.signal, AbortSignal.timeout(timeout), ...(options.signal ? [options.signal] : []), ...(signal ? [signal] : [])]);
    combined.throwIfAborted();
    const message: RpcMessage = { jsonrpc: "2.0", method, params: version === modern ? {
      ...params, _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientInfo": clientInfo, "io.modelcontextprotocol/clientCapabilities": {} },
    } : params };
    if (!notice) message.id = ++cursor;
    const result = await transport.send(message, combined, headers);
    if (notice) return;
    if (!isObject(result) || result.jsonrpc !== "2.0" || result.id !== message.id) throw new Error("Respuesta MCP sin correlación válida.");
    if (isObject(result.error) && typeof result.error.code === "number") throw new RpcError(result.error.code, result.error.data);
    if (!isObject(result.result)) throw new Error("Respuesta MCP sin resultado válido.");
    if (result.result.inputRequests !== undefined) throw new Error("El servidor requiere una interacción MCP todavía no autorizada.");
    return result.result;
  };
  const close = async () => {
    closing.abort();
    await transport.close();
  };
  try {
    if (version === modern) {
      transport.setVersion(version);
      await request("server/discover");
    } else {
      const initialized = await request("initialize", { protocolVersion: version, capabilities: {}, clientInfo });
      if (typeof initialized?.protocolVersion !== "string" || !supported.includes(initialized.protocolVersion) || initialized.protocolVersion === modern) {
        throw new Error("No se pudo negociar la versión MCP solicitada.");
      }
      version = initialized.protocolVersion as typeof version;
      transport.setVersion(version);
      await request("notifications/initialized", {}, undefined, true);
    }
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
  return {
    name: config.name, version,
    async tools() {
      const list: Tool[] = [];
      const names = new Set<string>();
      const cursors = new Set<string>();
      let next: string | undefined;
      do {
        const page = await request("tools/list", next ? { cursor: next } : {});
        if (!Array.isArray(page?.tools)) throw new Error("El servidor MCP no devolvió herramientas válidas.");
        for (const item of page.tools) {
          if (!isObject(item) || typeof item.name !== "string" || !/^[A-Za-z0-9_.-]{1,100}$/.test(item.name) || !isObject(item.inputSchema)) throw new Error("Definición de herramienta MCP inválida.");
          const remote = item.name;
          const rawName = "mcp__" + config.name + "__" + remote.replaceAll(".", "_");
          const name = rawName.length <= 64 ? rawName : rawName.slice(0, 51) + "_" + new Bun.CryptoHasher("sha256").update(rawName).digest("hex").slice(0, 12);
          if (names.has(name) || list.length >= 1024) throw new Error("Colisión o límite de herramientas MCP.");
          names.add(name);
          const schema = item.inputSchema;
          let fields: ReturnType<typeof headerFields>;
          try { fields = config.transport === "http" && version === modern ? headerFields(schema) : []; }
          catch { continue; }
          list.push({
            name, schema, description: typeof item.description === "string" ? item.description.slice(0, 2048) : remote,
            effect: config.transport === "http" ? "network" : "process",
            async run(args, context) {
              const result = await request("tools/call", { name: remote, arguments: args }, context.signal, false, parameterHeaders(fields, args));
              return { ok: result?.isError !== true, output: result ?? null };
            },
          });
        }
        next = typeof page.nextCursor === "string" && page.nextCursor ? page.nextCursor : undefined;
        if (next) {
          if (cursors.has(next) || cursors.size >= 32) throw new Error("Paginación MCP inválida.");
          cursors.add(next);
        }
      } while (next);
      return list;
    },
    close,
  };
}
