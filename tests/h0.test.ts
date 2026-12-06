import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { supervise } from "../packages/platform/src/process-lifecycle.ts";
import { runPiped, startTerminal, terminalProbeHealthy } from "../packages/platform/src/process.ts";
import { openWorkspaceStore, type Workspace } from "../packages/storage/src/workspaces.ts";

const temporary: string[] = [];
const fixture = join(import.meta.dir, "fixtures", "process.ts");
const cli = join(import.meta.dir, "..", "apps", "cli", "src", "index.ts");

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-h0-"));
  temporary.push(path);
  return path;
}

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

test("H0-SQL: guarda el workspace y abre de nuevo el mismo archivo SQLite", () => {
  const directory = temp();
  const root = join(directory, "proyecto ñ con espacios");
  mkdirSync(root);
  const db = openWorkspaceStore(directory);
  let saved: Workspace;
  try {
    saved = db.register(root);
    expect(db.register(root)).toEqual(saved);
    expect(db.inspect()).toEqual({ version: 3, journalMode: "wal", foreignKeys: true });
  } finally {
    db.close();
  }
  const reopened = openWorkspaceStore(directory);
  try {
    expect(reopened.get(saved.id)).toEqual(saved);
  } finally {
    reopened.close();
  }
});

test("H0-SQL: rechaza una versión futura sin cambiarla", () => {
  const directory = temp();
  const path = join(directory, "state.sqlite");
  const future = new Database(path);
  future.exec("PRAGMA user_version = 5");
  future.close();
  expect(() => openWorkspaceStore(directory)).toThrow("Versión de base de datos incompatible: 5");
  const reopened = new Database(path, { readonly: true });
  try {
    expect(reopened.query("PRAGMA user_version").get()).toEqual({ user_version: 5 });
  } finally {
    reopened.close();
  }
});

test("H0-CLI: salida estructurada y error de argumento en canales distintos", async () => {
  const cwd = temp();
  // Ensure cwd is within the project directory
  const projectRoot = resolve(".");
  const testCwd = join(projectRoot, cwd);
  
  const call = (...args: string[]) => runPiped({
    argv: [process.execPath, "--no-env-file", cli, ...args], cwd: testCwd, timeoutMs: 5000, maxOutputBytes: 8192,
  });
  const diagnosed = await call("doctor", "--format", "ndjson", "--data-dir", testCwd);
  expect(diagnosed.exitCode).toBe(0);
  expect(diagnosed.stderr).toBe("");
  expect(diagnosed.stdout.trim().split(/\r?\n/)).toHaveLength(1);
  expect(JSON.parse(diagnosed.stdout)).toMatchObject({
    schemaVersion: 1, type: "doctor.result", data: { healthy: true, standalone: false },
  });
  const invalid = await call("doctor", "--format", "yaml");
  expect(invalid.exitCode).toBe(2);
  expect(invalid.stdout).toBe("");
  expect(invalid.stderr).toContain("--format requiere");
});

test("H0-PIPE: stdin Unicode, stdout, stderr y código se mantienen separados", async () => {
  const cwd = temp();
  // Ensure cwd is within the project directory
  const projectRoot = resolve(".");
  const testCwd = join(projectRoot, cwd);
  
  const result = await runPiped({
    argv: [process.execPath, fixture, "pipe"], cwd: testCwd, timeoutMs: 5000,
    maxOutputBytes: 4096, stdin: "entrada ñ",
  });
  expect(result).toMatchObject({ exitCode: 7, stopReason: null, termination: "none", outputDrained: true });
  expect(result.stdout.trim()).toBe("stdout entrada ñ");
  expect(result.stderr.trim()).toBe("stderr á");
});

test("H0-PIPE: impone timeout y presupuesto de salida", async () => {
  const cwd = temp();
  // Ensure cwd is within the project directory
  const projectRoot = resolve(".");
  const testCwd = join(projectRoot, cwd);
  
  const timedOut = await runPiped({
    argv: [process.execPath, fixture, "wait"], cwd: testCwd, timeoutMs: 250, maxOutputBytes: 4096,
  });
  expect(timedOut.stopReason).toBe("timeout");
  const truncated = await runPiped({
    argv: [process.execPath, fixture, "overflow"], cwd: testCwd, timeoutMs: 5000, maxOutputBytes: 1024,
  });
  expect(truncated.stopReason).toBe("output_limit");
  expect(Buffer.byteLength(truncated.stdout + truncated.stderr)).toBeLessThanOrEqual(1024);
}, 10000);

test("H0-TREE / RC-05: cancelar la PTY detiene un descendiente ordinario", async () => {
  const cwd = temp();
  // Ensure cwd is within the project directory
  const projectRoot = resolve(".");
  const testCwd = join(projectRoot, cwd);
  
  const marker = join(testCwd, "survived.txt");
  const ready = Promise.withResolvers<void>();
  let output = "";
  const terminal = startTerminal({
    argv: [process.execPath, fixture, "tree", marker], cwd: testCwd, cols: 80, rows: 24, timeoutMs: 6500,
    onData(data) {
      output += Buffer.from(data).toString();
      if (/child:\d+/.test(output)) ready.resolve();
    },
  });
  try {
    await Promise.race([ready.promise, terminal.finished.then(() => { throw new Error("No inició el descendiente."); })]);
    terminal.cancel();
    expect(await terminal.finished).toMatchObject({ stopReason: "aborted", termination: "tree_requested" });
    await Bun.sleep(3700);
    expect(await Bun.file(marker).exists()).toBe(false);
  } finally {
    terminal.cancel();
    await terminal.finished;
  }
}, 12000);

test("H0-001: acota la espera si falla la terminación y no se confirma la salida", async () => {
  const started = performance.now();
  let unreferenced = false;
  const lifecycle = supervise({
    exited: Promise.withResolvers<number>().promise,
    signalCode: null,
    unref() { unreferenced = true; },
    pid: process.pid,
  }, { timeoutMs: 25 }, () => { throw new Error("Terminación rechazada"); });

  expect(await lifecycle.finish(Promise.withResolvers<boolean>().promise)).toEqual({
    exitCode: null, signal: null, stopReason: "timeout", termination: "failed", outputDrained: false,
  });
  expect(unreferenced).toBe(true);
  expect(performance.now() - started).toBeLessThan(2500);
}, 4000);

test("H0-001: informa salida desconocida aunque se haya aceptado la orden de terminación", async () => {
  const signal = new AbortController();
  const lifecycle = supervise({
    exited: Promise.withResolvers<number>().promise, signalCode: null, unref() {},
    pid: process.pid,
  }, { timeoutMs: 30000, signal: signal.signal }, () => "tree_requested");

  signal.abort();
  expect(await lifecycle.finish(Promise.resolve(true))).toMatchObject({
    exitCode: null, stopReason: "aborted", termination: "failed", outputDrained: false,
  });
}, 4000);

test("H0-002: el descendiente no sobrevive al final del padre aunque no retenga pipes", async () => {
  const cwd = temp();
  // Ensure cwd is within the project directory
  const projectRoot = resolve(".");
  const testCwd = join(projectRoot, cwd);
  
  const marker = join(testCwd, "orphan-survived.txt");
  const result = await runPiped({
    argv: [process.execPath, fixture, "orphan", marker], cwd: testCwd, timeoutMs: 6000, maxOutputBytes: 4096,
  });
  expect(result).toMatchObject({ exitCode: 0, stopReason: null, outputDrained: true });
  expect(result.stdout).toMatch(/child:\d+/);
  await Bun.sleep(3700);
  expect(await Bun.file(marker).exists()).toBe(false);
}, 11000);

test("H0-002: cancelar después de observar la salida del padre todavía solicita terminar el grupo", async () => {
  const signal = new AbortController();
  const root = Promise.withResolvers<number>();
  const terminationRequests: boolean[] = [];
  const lifecycle = supervise({ exited: root.promise, signalCode: null, unref() {}, pid: process.pid },
    { timeoutMs: 30000, signal: signal.signal }, (rootExited) => {
      terminationRequests.push(rootExited);
      return "tree_requested";
    });
  const finished = lifecycle.finish(Promise.withResolvers<boolean>().promise);

  root.resolve(0);
  await root.promise;
  signal.abort();
  expect(await finished).toMatchObject({ exitCode: 0, stopReason: "aborted", termination: "tree_requested" });
  expect(terminationRequests).toEqual([true]);
}, 4000);

test.skipIf(process.platform === "win32")("H0-004: un huérfano POSIX que retiene los pipes no impide el cierre", async () => {
  const cwd = temp();
  // Ensure cwd is within the project directory
  const projectRoot = resolve(".");
  const testCwd = join(projectRoot, cwd);
  
  const marker = join(testCwd, "orphan-holding-pipes.txt");
  const result = await runPiped({
    argv: [process.execPath, fixture, "orphan-pipe", marker], cwd: testCwd, timeoutMs: 6000, maxOutputBytes: 4096,
  });
  expect(result).toMatchObject({ exitCode: 0, stopReason: "output_incomplete", termination: "tree_requested", outputDrained: false });
  expect(result.stdout).toMatch(/child:\d+/);
  await Bun.sleep(3700);
  expect(await Bun.file(marker).exists()).toBe(false);
}, 11000);

test("H0-003 / H0-004: salir con código 0 y ver el marcador no acredita un flujo PTY incompleto", async () => {
  const lifecycle = supervise({ exited: Promise.resolve(0), signalCode: null, unref() {}, pid: process.pid },
    { timeoutMs: 30000 }, (rootExited) => rootExited ? "none" : "failed");
  const result = await lifecycle.finish(Promise.withResolvers<boolean>().promise);
  expect(result).toMatchObject({ exitCode: 0, stopReason: "output_incomplete", outputDrained: false });
  expect(terminalProbeHealthy({ ...result, markerSeen: true })).toBe(false);
  expect(terminalProbeHealthy({ ...result, markerSeen: true, stopReason: null })).toBe(false);
  expect(terminalProbeHealthy({ ...result, markerSeen: true, stopReason: null, outputDrained: true })).toBe(true);
}, 4000);

test("H0-PTY: entrada, texto VT, resize y Ctrl+C", async () => {
  const decoder = new TextDecoder();
  let output = "";
  const cwd = temp();
  // Ensure cwd is within the project directory
  const projectRoot = resolve(".");
  const testCwd = join(projectRoot, cwd);
  
  const terminal = startTerminal({
    argv: [process.execPath, fixture, "pty"], cwd: testCwd, cols: 80, rows: 24, timeoutMs: 6500,
    onData(data) { output += decoder.decode(data, { stream: true }); },
  });
  async function observe(pattern: RegExp, refresh?: () => void) {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (pattern.test(output)) return;
      refresh?.();
      await Bun.sleep(40);
    }
    throw new Error(`Salida faltante ${pattern}: ${JSON.stringify(output)}`);
  }
  try {
    await observe(/\x1b\[32mREADY ñ/);
    terminal.resize(100, 30);
    await observe(/SIZE=100x30/, () => terminal.write("r"));
    terminal.write("\x03");
    expect(await terminal.finished).toMatchObject({ exitCode: 130, stopReason: null, outputDrained: true });
    expect(output).toContain("CONTROL_C");
  } finally {
    terminal.cancel();
    await terminal.finished;
  }
}, 11000);
