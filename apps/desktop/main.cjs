"use strict";

const { app, BrowserWindow, dialog, ipcMain, protocol } = require("electron");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { constants } = require("node:fs");
const { open, readFile, realpath, stat } = require("node:fs/promises");
const { isAbsolute, join, relative, sep } = require("node:path");
const { StringDecoder } = require("node:string_decoder");

const appUrl = "scode://desktop/index.html";
const executable = process.env.SCODE_EXECUTABLE || "scode";
const dataDir = process.env.SCODE_DATA_DIR;
const allowTools = new Set(["apply_patch", "git_status", "git_diff", "run_command", "terminal", "browser", "web_search"]);
const idPattern = /^[\w.-]{1,128}$/u;
const contentTypes = new Map([
  ["/index.html", "text/html; charset=utf-8"],
  ["/desktop.css", "text/css; charset=utf-8"],
  ["/renderer.js", "text/javascript; charset=utf-8"],
]);
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: "scode", privileges: { standard: true, secure: true } }]);

let window;
let workspace = process.cwd();
let attachments = [];
let active;
let closing = false;
const previewTools = new Set();
const previews = new Map();

function fail(message) {
  throw new Error(message);
}

function invoke(channel, callback) {
  ipcMain.handle("scode:" + channel, (event, payload) => {
    const frame = event.senderFrame;
    const main = window?.webContents.mainFrame;
    if (!window || event.sender !== window.webContents || !frame || !main || frame.url !== appUrl
        || frame.routingId !== main.routingId || frame.processId !== main.processId) fail("Origen IPC no autorizado.");
    return callback(payload);
  });
}

function start(args, stdio = ["ignore", "pipe", "pipe"]) {
  return spawn(executable, args, { cwd: workspace, stdio, windowsHide: true, shell: false });
}

function options(format) {
  return ["--workspace", workspace, "--format", format, ...(dataDir ? ["--data-dir", dataDir] : [])];
}

function cli(command, acceptable = [0]) {
  return new Promise((resolve, reject) => {
    const child = start([...command, ...options("ndjson")]);
    const out = new StringDecoder("utf8");
    const error = new StringDecoder("utf8");
    let stdout = "";
    let stderr = "";
    let oversized = false;
    child.stdout.on("data", (chunk) => {
      if (oversized || stdout.length + chunk.length > 4_000_000) oversized = true;
      else stdout += out.write(chunk);
    });
    child.stderr.on("data", (chunk) => { stderr = (stderr + error.write(chunk)).slice(-16_000); });
    child.once("error", reject);
    child.once("close", (code) => {
      if (oversized) return reject(new Error("La respuesta de SCode supera el límite del cliente."));
      if (!acceptable.includes(code)) return reject(new Error((stderr + error.end()).trim() || "SCode terminó con código " + code + "."));
      try {
        const record = JSON.parse((stdout + out.end()).trim());
        if (record.schemaVersion !== 1) fail("Respuesta CLI incompatible.");
        resolve(record.data);
      } catch (cause) {
        reject(cause);
      }
    });
  });
}

function validId(value) {
  return typeof value === "string" && idPattern.test(value) && !value.startsWith("-");
}

function send(event) {
  if (window && !window.isDestroyed()) window.webContents.send("scode:event", event);
}

function trackPreview(event) {
  const id = event?.correlationId;
  if (!validId(id)) return;
  if (event.type === "tool.proposed" && event.payload?.name === "browser") {
    previewTools.add(id);
    if (previewTools.size > 1000) previewTools.delete(previewTools.values().next().value);
  }
  if (event.type === "tool.finished" && previewTools.delete(id) && event.payload?.ok) {
    const artifact = event.payload.output;
    if (artifact?.mimeType === "image/jpeg" && typeof artifact.path === "string" && /^[a-f0-9]{64}$/u.test(artifact.sha256 ?? "")) {
      previews.set(id, { path: artifact.path, sha256: artifact.sha256 });
      if (previews.size > 50) previews.delete(previews.keys().next().value);
    }
  }
}

async function state() {
  const currentWorkspace = workspace;
  const [profiles, sessions] = await Promise.all([cli(["profile", "list"]), cli(["session", "list"])]);
  if (currentWorkspace !== workspace) return state();
  return {
    workspace,
    attachments: [...attachments],
    profiles: Array.isArray(profiles) ? profiles.filter((entry) => validId(entry?.id)).map(({ id, model }) => ({ id, model })) : [],
    sessions: Array.isArray(sessions) ? sessions.filter((entry) => validId(entry?.id)).map(({ id, title }) => ({ id, title })) : [],
  };
}

function cancel() {
  if (!active || active.cancelled) return;
  control("cancel");
  active.cancelled = true;
}

function control(type) {
  if (!active) fail("No hay un turno activo.");
  if (active.process.stdin.destroyed || !active.process.stdin.writable) fail("Ya se cerró el canal de control.");
  active.process.stdin.write(JSON.stringify({ type }) + "\n");
}

function checkIdle() {
  if (active) fail("Hay un turno activo en esta ventana.");
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

invoke("state", state);
invoke("workspace", async () => {
  checkIdle();
  const result = await dialog.showOpenDialog(window, { properties: ["openDirectory"] });
  if (!result.canceled && result.filePaths[0]) {
    const canonical = await realpath(result.filePaths[0]);
    checkIdle();
    workspace = canonical;
    attachments = [];
    previews.clear();
    previewTools.clear();
  }
  return state();
});
invoke("attachments", async () => {
  checkIdle();
  const selectedWorkspace = workspace;
  const result = await dialog.showOpenDialog(window, { defaultPath: workspace, properties: ["openFile", "multiSelections"] });
  checkIdle();
  if (workspace !== selectedWorkspace) fail("El workspace cambió.");
  if (result.canceled) return [...attachments];
  if (result.filePaths.length > 12) fail("Selecciona hasta 12 adjuntos.");
  const kept = await Promise.all(result.filePaths.map(async (path) => {
    const canonical = await realpath(path);
    const name = relative(selectedWorkspace, canonical);
    if (!name || isAbsolute(name) || name === ".." || name.startsWith(".." + sep) || !(await stat(canonical)).isFile()) {
      fail("Cada adjunto debe ser un archivo dentro del workspace.");
    }
    return name;
  }));
  checkIdle();
  if (workspace !== selectedWorkspace) fail("El workspace cambió.");
  attachments = kept;
  return [...attachments];
});
invoke("events", async (id) => {
  if (!validId(id)) fail("Sesión no válida.");
  const currentWorkspace = workspace;
  const result = await cli(["session", "export", id]);
  if (currentWorkspace !== workspace) fail("El workspace cambió.");
  const events = Array.isArray(result?.events) ? result.events : [];
  for (const event of events) trackPreview(event);
  return events.slice(-350);
});
invoke("checkpoints", async (id) => {
  if (!validId(id)) fail("Sesión no válida.");
  const result = await cli(["session", "checkpoints", id]);
  return Array.isArray(result) ? result.slice(-200) : [];
});
invoke("restore", async (request) => {
  checkIdle();
  if (!object(request) || !validId(request.id) || !Number.isSafeInteger(request.after) || request.after < 0) {
    fail("Checkpoint no válido.");
  }
  const currentWorkspace = workspace;
  const confirmation = await dialog.showMessageBox(window, {
    type: "warning", title: "Restaurar archivos", message: "¿Restaurar los archivos registrados después del checkpoint?",
    buttons: ["Restaurar", "Cancelar"], defaultId: 1, cancelId: 1,
  });
  if (confirmation.response !== 0) return null;
  checkIdle();
  if (currentWorkspace !== workspace) fail("El workspace cambió.");
  return cli(["session", "restore", request.id, "files", String(request.after)], [0, 1]);
});
invoke("fork", async (id) => {
  checkIdle();
  if (!validId(id)) fail("Sesión no válida.");
  return cli(["session", "fork", id]);
});
invoke("preview", async (id) => {
  const artifact = validId(id) && previews.get(id);
  if (!artifact) fail("No hay una captura autorizada para este evento.");
  const currentWorkspace = workspace;
  const target = await realpath(join(currentWorkspace, artifact.path));
  const name = relative(currentWorkspace, target);
  if (!name || name === ".." || name.startsWith(".." + sep) || isAbsolute(name)) fail("La captura salió del workspace.");
  const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 1_048_576) fail("Archivo de captura inválido.");
    const buffer = Buffer.alloc(info.size + 1);
    let size = 0;
    while (size < buffer.length) {
      const read = await handle.read(buffer, size, buffer.length - size, size);
      if (!read.bytesRead) break;
      size += read.bytesRead;
    }
    const bytes = buffer.subarray(0, size);
    if (size !== info.size || workspace !== currentWorkspace
        || createHash("sha256").update(bytes).digest("hex") !== artifact.sha256) fail("La captura cambió desde su registro.");
    return "data:image/jpeg;base64," + bytes.toString("base64");
  } finally {
    await handle.close();
  }
});
invoke("submit", async (request) => {
  checkIdle();
  if (!object(request) || typeof request.objective !== "string" || !request.objective.trim()
      || request.objective.length > 16_000 || !validId(request.profile)
      || (request.sessionId !== undefined && !validId(request.sessionId))
      || !Array.isArray(request.allow) || request.allow.length > allowTools.size
      || !request.allow.every((tool) => allowTools.has(tool)) || typeof request.sendAttachments !== "boolean") {
    fail("Solicitud de turno no válida.");
  }
  const grants = [...new Set(request.allow)];
  const args = [
    ...(request.sessionId ? ["resume", request.sessionId] : ["run"]),
    ...options("ndjson"), "--profile", request.profile, "--control-stdin",
    ...grants.flatMap((tool) => ["--allow", tool]),
    ...(grants.includes("browser") ? ["--browser"] : []),
    ...attachments.map((file) => "--attach=" + file),
    ...(request.sendAttachments ? ["--send-attachments"] : []),
    "--", request.objective.trim(),
  ];
  const child = start(args, ["pipe", "pipe", "pipe"]);
  const decoder = new StringDecoder("utf8");
  const errors = new StringDecoder("utf8");
  let pending = "";
  let stderr = "";
  let transportInvalid = false;
  let complete;
  const done = new Promise((resolve) => { complete = resolve; });
  const job = { process: child, done, cancelled: false };
  active = job;
  child.stdin.on("error", () => {});
  child.stderr.on("data", (chunk) => { stderr = (stderr + errors.write(chunk)).slice(-16_000); });
  function stopInvalidTransport() {
    transportInvalid = true;
    try { cancel(); } catch { /* The CLI may already be exiting. */ }
  }
  function eventLine(line) {
    if (!line.trim() || transportInvalid) return;
    try {
      const value = JSON.parse(line);
      if (!object(value) || value.schemaVersion !== 1 || typeof value.type !== "string") fail("Evento incompatible.");
      trackPreview(value);
      send(value);
    } catch {
      stopInvalidTransport();
    }
  }
  child.stdout.on("data", (chunk) => {
    if (transportInvalid) return;
    pending += decoder.write(chunk);
    let split;
    while ((split = pending.indexOf("\n")) >= 0 && !transportInvalid) {
      const line = pending.slice(0, split);
      pending = pending.slice(split + 1);
      if (line.length > 4_000_000) {
        stopInvalidTransport();
        return;
      }
      eventLine(line);
    }
    if (pending.length > 4_000_000) {
      stopInvalidTransport();
    }
  });
  function finished(code, error) {
    if (active !== job) return;
    active = undefined;
    complete();
    send({ schemaVersion: 1, type: "desktop.finished", code, error });
  }
  child.once("error", (error) => finished(1, error.message));
  child.once("close", (code) => {
    eventLine(pending + decoder.end());
    finished(code, transportInvalid ? "SCode emitió un evento inválido o demasiado grande." : (stderr + errors.end()).trim());
  });
  attachments = [];
  return { started: true };
});
invoke("cancel", cancel);
invoke("browser-resume", () => control("browser.resume"));

async function createWindow() {
  window = new BrowserWindow({
    show: false, title: "SCode", width: 1160, height: 780, minWidth: 680, minHeight: 490,
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false, preload: join(__dirname, "preload.cjs"),
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-frame-navigate", (event) => {
    if (!event.isMainFrame || event.url !== appUrl) event.preventDefault();
  });
  window.webContents.session.setPermissionRequestHandler((_contents, _name, callback) => callback(false));
  window.on("close", (event) => {
    if (!active || closing) return;
    event.preventDefault();
    const turn = active;
    try { cancel(); } catch { /* The CLI may already be exiting. */ }
    void turn.done.then(() => {
      closing = true;
      if (window && !window.isDestroyed()) window.close();
    });
  });
  window.once("ready-to-show", () => window.show());
  await window.loadURL(appUrl);
}

app.whenReady().then(async () => {
  workspace = await realpath(process.env.SCODE_WORKSPACE || workspace);
  protocol.handle("scode", async (request) => {
    const url = new URL(request.url);
    const type = contentTypes.get(url.pathname);
    if (url.host !== "desktop" || request.method !== "GET" || !type) return new Response(null, { status: 404 });
    const bytes = await readFile(join(__dirname, url.pathname.slice(1)));
    return new Response(bytes, { headers: { "Content-Type": type, "Content-Security-Policy": csp } });
  });
  await createWindow();
}).catch((error) => {
  dialog.showErrorBox("SCode", error instanceof Error ? error.message : String(error));
  app.quit();
});

app.on("window-all-closed", () => app.quit());
