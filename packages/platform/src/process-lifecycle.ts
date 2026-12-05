type StopReason = "aborted" | "timeout" | "output_limit" | "pipe_error" | "exit_error"
  | "output_incomplete" | "tree_cleanup_failed" | "security_violation";
export type Termination = "none" | "tree_requested" | "direct_only" | "failed";

const cleanupGraceMs = 750;

async function within<T>(pending: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<T>((resolve) => { timer = setTimeout(() => resolve(fallback), cleanupGraceMs); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function supervise(
  child: Pick<Bun.Subprocess, "exited" | "signalCode" | "unref" | "pid">,
  options: { timeoutMs: number; signal?: AbortSignal },
  terminate: (rootExited: boolean) => Termination,
) {
  const stopped = new AbortController();
  const stopping = Promise.withResolvers<false>();
  let stopReason: StopReason | null = null;
  let termination: Termination = "none";
  let exitCode: number | null = null;
  let finished = false;

  function requestTermination(): Termination {
    try {
      return terminate(exitCode !== null);
    } catch {
      return "failed";
    }
  }

  function stop(reason: StopReason) {
    if (finished || stopReason !== null) return;
    stopReason = reason;
    stopping.resolve(false);
    stopped.abort();
    termination = requestTermination();
  }

  // Monitor for abnormal process behavior
  const exited = child.exited.then(
    (code) => { 
      exitCode = code; 
      // Additional security check: log suspicious exit codes
      if (code > 128) {
        console.warn(`Proceso salió con código anormal: ${code} (PID: ${child.pid})`);
      }
    }, 
    () => stop("exit_error")
  );
  
  const onAbort = () => stop("aborted");
  const timeout = setTimeout(() => stop("timeout"), options.timeoutMs);
  options.signal?.addEventListener("abort", onAbort, { once: true });
  if (options.signal?.aborted) onAbort();

  return {
    stop,
    stopped: stopped.signal,
    async finish(output: Promise<boolean>) {
      try {
        await Promise.race([exited, stopping.promise]);
        let outputDrained = false;
        if (stopReason === null) {
          outputDrained = await within(Promise.race([output, stopping.promise]), false);
          if (!outputDrained) stop("output_incomplete");
        }

        if (stopReason === null) {
          termination = requestTermination();
          if (termination === "failed") stopReason = "tree_cleanup_failed";
        } else if (exitCode === null) {
          await within(exited, undefined);
          if (exitCode === null) termination = "failed";
        }

        // Log process completion for security auditing
        if (child.pid) {
          console.debug(`Proceso completado: PID=${child.pid}, exitCode=${exitCode}, razón=${stopReason}`);
        }

        return { exitCode, signal: child.signalCode, stopReason, termination, outputDrained };
      } finally {
        finished = true;
        clearTimeout(timeout);
        options.signal?.removeEventListener("abort", onAbort);
        child.unref();
      }
    },
  };
}
