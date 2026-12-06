import { dirname, join, resolve } from "node:path";
import { supervise, type Termination } from "./process-lifecycle.ts";
import { windowsJobArgument } from "./windows-job.ts";

export { runWindowsJob, windowsJobArgument } from "./windows-job.ts";

interface ProcessOptions {
  argv: readonly [string, ...string[]];
  cwd: string;
  env?: Record<string, string>;
  timeoutMs: number;
  signal?: AbortSignal;
}

function windowsSystemExecutable(name: string): string {
  return join(process.env.SystemRoot ?? "C:\\Windows", "System32", name);
}

function prepareSpawn(options: ProcessOptions) {
  options.signal?.throwIfAborted();
  if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 2_147_483_647) {
    throw new RangeError("El timeout del proceso no es válido.");
  }

  const env: Record<string, string> = {};
  for (const name of ["PATH", "SystemRoot", "WINDIR", "TMP", "TEMP", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "TERM"]) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  Object.assign(env, options.env);
  if (process.platform !== "win32") {
    return { argv: [...options.argv], spawn: { cwd: options.cwd, env, detached: true } };
  }

  const launcher = Bun.isStandaloneExecutable
    ? [process.execPath, windowsJobArgument]
    : [process.execPath, "--no-env-file", join(import.meta.dir, "windows-job.ts")];
  // Resolve the target cwd separately so Bun starts the launcher from trusted code.
  for (const name of Object.keys(env)) {
    if (["BUN_OPTIONS", "BUN_BE_BUN", "SYSTEMROOT"].includes(name.toUpperCase())) delete env[name];
  }
  env.SystemRoot = process.env.SystemRoot ?? "C:\\Windows";
  return {
    argv: [...launcher, resolve(options.cwd), ...options.argv],
    spawn: { cwd: Bun.isStandaloneExecutable ? dirname(process.execPath) : import.meta.dir, env },
  };
}

function terminate(child: Bun.Subprocess, rootExited: boolean): Termination {
  if (process.platform === "win32") {
    // Windows closes the launcher's Job Object on exit and terminates its members.
    if (rootExited || child.exitCode !== null || child.signalCode !== null) return "none";
    child.kill("SIGKILL");
    return "tree_requested";
  }

  // shortcut: POSIX groups cover members that retain the group. Use OS containment when session-changing descendants must be managed.
  try {
    process.kill(-child.pid, "SIGKILL");
    return "tree_requested";
  } catch (error) {
    // Try the attached child if the OS rejected group termination.
    if (rootExited || child.exitCode !== null || child.signalCode !== null) {
      return (error as NodeJS.ErrnoException).code === "ESRCH" ? "none" : "failed";
    }
    child.kill("SIGKILL");
    return "direct_only";
  }
}

export async function runPiped(options: ProcessOptions & { stdin?: string; maxOutputBytes: number }) {
  if (!Number.isSafeInteger(options.maxOutputBytes) || options.maxOutputBytes < 1) {
    throw new RangeError("El límite de salida del proceso no es válido.");
  }
  const { argv, spawn } = prepareSpawn(options);
  const child = Bun.spawn(argv, {
    ...spawn,
    stdin: options.stdin === undefined ? "ignore" : new Blob([options.stdin]),
    stdout: "pipe", stderr: "pipe",
  });
  const control = supervise(child, options, (rootExited) => terminate(child, rootExited));
  let remaining = options.maxOutputBytes;
  const stdout: string[] = [];
  const stderr: string[] = [];

  async function capture(stream: typeof child.stdout, parts: string[]): Promise<void> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    const cancel = () => { void reader.cancel().catch(() => {}); };
    control.stopped.addEventListener("abort", cancel, { once: true });
    if (control.stopped.aborted) cancel();
    try {
      while (!control.stopped.aborted) {
        const chunk = await reader.read();
        if (control.stopped.aborted) break;
        if (chunk.done) {
          parts.push(decoder.decode());
          break;
        }
        const bytes = Math.min(remaining, chunk.value.byteLength);
        if (bytes > 0) parts.push(decoder.decode(chunk.value.subarray(0, bytes), { stream: true }));
        remaining -= bytes;
        if (bytes < chunk.value.byteLength) {
          control.stop("output_limit");
          break;
        }
      }
    } finally {
      control.stopped.removeEventListener("abort", cancel);
      reader.releaseLock();
    }
  }

  let pipeFailure: { error: unknown } | undefined;
  const captured = Promise.all([capture(child.stdout, stdout), capture(child.stderr, stderr)]).then(
    () => true,
    (error: unknown) => {
      if (!control.stopped.aborted) {
        pipeFailure = { error };
        control.stop("pipe_error");
      }
      return false;
    },
  );
  const result = await control.finish(captured);
  if (pipeFailure) throw pipeFailure.error;
  return { ...result, stdout: stdout.join(""), stderr: stderr.join("") };
}

export function startTerminal(options: ProcessOptions & {
  cols: number;
  rows: number;
  onData: (data: Uint8Array) => void;
}) {
  const streamClosed = Promise.withResolvers<boolean>();
  const { argv, spawn } = prepareSpawn(options);
  let receiving = true;
  const child = Bun.spawn(argv, {
    ...spawn,
    terminal: {
      cols: options.cols,
      rows: options.rows,
      data: (_terminal, data) => { if (receiving) options.onData(data); },
      exit: (_terminal, code) => streamClosed.resolve(code === 0),
    },
  });
  const terminal = child.terminal;
  if (!terminal) throw new Error("Bun no entregó el terminal del proceso.");
  const control = supervise(child, options, (rootExited) => terminate(child, rootExited));
  const finished = control.finish(streamClosed.promise).finally(() => {
    receiving = false;
    terminal.unref();
    terminal.close();
  });

  return {
    pid: child.pid,
    write: (data: string | Uint8Array) => terminal.write(data),
    resize: (cols: number, rows: number) => terminal.resize(cols, rows),
    signal(signal: "SIGINT" | "SIGTERM" | "SIGKILL") {
      if (signal === "SIGINT") return void terminal.write("\x03");
      if (signal === "SIGTERM" && process.platform !== "win32") {
        process.kill(-child.pid, "SIGTERM");
      } else {
        control.stop("aborted");
      }
    },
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

export function terminalProbeHealthy(pty: Awaited<ReturnType<typeof probeTerminal>>): boolean {
  return pty.exitCode === 0 && pty.markerSeen && pty.outputDrained && pty.stopReason === null;
}
