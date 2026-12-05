import { join } from "node:path";

interface ProcessOptions {
  argv: readonly [string, ...string[]];
  cwd: string;
  env?: Record<string, string>;
  timeoutMs: number;
  signal?: AbortSignal;
}

type StopReason = "aborted" | "timeout" | "output_limit" | "pipe_error";
type Termination = "none" | "tree_requested" | "direct_only" | "failed";

interface ProcessResult {
  exitCode: number;
  signal: string | number | null;
  stopReason: StopReason | null;
  termination: Termination;
}

function windowsSystemExecutable(name: string): string {
  return join(process.env.SystemRoot ?? "C:\\Windows", "System32", name);
}

function spawnOptions(options: ProcessOptions) {
  options.signal?.throwIfAborted();
  if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 2_147_483_647) {
    throw new RangeError("El timeout del proceso no es válido.");
  }

  const env: Record<string, string> = {};
  for (const name of ["PATH", "SystemRoot", "WINDIR", "TMP", "TEMP", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "TERM"]) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  return { cwd: options.cwd, env: { ...env, ...options.env }, detached: process.platform !== "win32" };
}

async function terminate(child: Bun.Subprocess): Promise<Termination> {
  // shortcut: taskkill no contiene procesos que se desliguen o sobrevivan a un padre ya salido. Validar Job Objects si H0 exige esa garantía.
  try {
    if (process.platform === "win32") {
      if (child.exitCode !== null || child.signalCode !== null) return "failed";
      const killer = Bun.spawn([windowsSystemExecutable("taskkill.exe"), "/PID", String(child.pid), "/T", "/F"], {
        stdin: "ignore", stdout: "ignore", stderr: "ignore", timeout: 3000, killSignal: "SIGKILL",
      });
      if (await killer.exited === 0) return "tree_requested";
    } else {
      process.kill(-child.pid, "SIGKILL");
      return "tree_requested";
    }
  } catch {
    // Try the attached child if the OS rejected group termination.
  }

  if (child.exitCode !== null || child.signalCode !== null) return "failed";
  try {
    child.kill("SIGKILL");
    return "direct_only";
  } catch {
    return "failed";
  }
}

function supervise(child: Bun.Subprocess, options: ProcessOptions) {
  const stopped = new AbortController();
  let stopReason: StopReason | null = null;
  let termination: Promise<Termination> | undefined;
  const stop = (reason: StopReason) => {
    if (stopReason !== null) return;
    stopReason = reason;
    termination = terminate(child);
    stopped.abort();
  };
  const onAbort = () => stop("aborted");
  const timeout = setTimeout(() => stop("timeout"), options.timeoutMs);
  timeout.unref();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  if (options.signal?.aborted) onAbort();

  return {
    stop,
    stopped: stopped.signal,
    async result(): Promise<ProcessResult> {
      const exitCode = await child.exited;
      return { exitCode, signal: child.signalCode, stopReason, termination: await (termination ?? "none") };
    },
    dispose() {
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", onAbort);
    },
  };
}

export async function runPiped(options: ProcessOptions & { stdin?: string; maxOutputBytes: number }) {
  if (!Number.isSafeInteger(options.maxOutputBytes) || options.maxOutputBytes < 1) {
    throw new RangeError("El límite de salida del proceso no es válido.");
  }
  const child = Bun.spawn([...options.argv], {
    ...spawnOptions(options),
    stdin: options.stdin === undefined ? "ignore" : new Blob([options.stdin]),
    stdout: "pipe", stderr: "pipe",
  });
  const control = supervise(child, options);
  let remaining = options.maxOutputBytes;

  async function capture(stream: typeof child.stdout): Promise<string> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    const parts: string[] = [];
    const cancel = () => { void reader.cancel().catch(() => {}); };
    control.stopped.addEventListener("abort", cancel, { once: true });
    if (control.stopped.aborted) cancel();
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const bytes = Math.min(remaining, chunk.value.byteLength);
        if (bytes > 0) parts.push(decoder.decode(chunk.value.subarray(0, bytes), { stream: true }));
        remaining -= bytes;
        if (bytes < chunk.value.byteLength) {
          control.stop("output_limit");
          break;
        }
      }
      return parts.join("") + (control.stopped.aborted ? "" : decoder.decode());
    } finally {
      control.stopped.removeEventListener("abort", cancel);
      reader.releaseLock();
    }
  }

  try {
    const [stdout, stderr] = await Promise.all([capture(child.stdout), capture(child.stderr)]);
    return { ...await control.result(), stdout, stderr };
  } catch (error) {
    control.stop("pipe_error");
    await child.exited.catch(() => {});
    throw error;
  } finally {
    control.dispose();
  }
}

export function startTerminal(options: ProcessOptions & {
  cols: number;
  rows: number;
  onData: (data: Uint8Array) => void;
}) {
  const streamClosed = Promise.withResolvers<boolean>();
  const child = Bun.spawn([...options.argv], {
    ...spawnOptions(options),
    terminal: {
      cols: options.cols,
      rows: options.rows,
      data: (_terminal, data) => options.onData(data),
      exit: (_terminal, code) => streamClosed.resolve(code === 0),
    },
  });
  const terminal = child.terminal;
  if (!terminal) throw new Error("Bun no entregó el terminal del proceso.");
  const control = supervise(child, options);
  const finished = (async () => {
    await child.exited;
    let drainTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const outputDrained = await Promise.race([
        streamClosed.promise,
        new Promise<false>((resolve) => { drainTimer = setTimeout(() => resolve(false), 750); }),
      ]);
      return { ...await control.result(), outputDrained };
    } finally {
      clearTimeout(drainTimer);
    }
  })().finally(() => {
    control.dispose();
    terminal.close();
  });

  return {
    write: (data: string | Uint8Array) => terminal.write(data),
    resize: (cols: number, rows: number) => terminal.resize(cols, rows),
    cancel: () => control.stop("aborted"),
    finished,
  };
}

export async function probeTerminal(cwd: string, signal: AbortSignal) {
  const marker = "SCODE_PTY_OK";
  const argv: ProcessOptions["argv"] = process.platform === "win32"
    ? [windowsSystemExecutable("cmd.exe"), "/d", "/c", `echo ${marker}`]
    : ["/bin/sh", "-c", `printf '%s\\n' '${marker}'`];
  const decoder = new TextDecoder();
  let output = "";
  const terminal = startTerminal({
    argv, cwd, signal, timeoutMs: 5000, cols: 80, rows: 24,
    onData(data) { output = (output + decoder.decode(data, { stream: true })).slice(-4096); },
  });
  const result = await terminal.finished;
  return { ...result, markerSeen: (output + decoder.decode()).includes(marker) };
}
