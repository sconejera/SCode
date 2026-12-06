"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.supervise = supervise;
const cleanupGraceMs = 750;
async function within(pending, fallback) {
    let timer;
    try {
        return await Promise.race([
            pending,
            new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), cleanupGraceMs); }),
        ]);
    }
    finally {
        clearTimeout(timer);
    }
}
function supervise(child, options, terminate) {
    const stopped = new AbortController();
    const stopping = Promise.withResolvers();
    let stopReason = null;
    let termination = "none";
    let exitCode = null;
    let finished = false;
    function requestTermination() {
        try {
            return terminate(exitCode !== null);
        }
        catch {
            return "failed";
        }
    }
    function stop(reason) {
        if (finished || stopReason !== null)
            return;
        stopReason = reason;
        stopping.resolve(false);
        stopped.abort();
        termination = requestTermination();
    }
    // Monitor for abnormal process behavior
    const exited = child.exited.then((code) => {
        exitCode = code;
        // Additional security check: log suspicious exit codes
        if (code > 128) {
            console.warn(`Proceso salió con código anormal: ${code} (PID: ${child.pid})`);
        }
    }, () => stop("exit_error"));
    const onAbort = () => stop("aborted");
    const timeout = setTimeout(() => stop("timeout"), options.timeoutMs);
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (options.signal?.aborted)
        onAbort();
    return {
        stop,
        stopped: stopped.signal,
        async finish(output) {
            try {
                await Promise.race([exited, stopping.promise]);
                let outputDrained = false;
                if (stopReason === null) {
                    outputDrained = await within(Promise.race([output, stopping.promise]), false);
                    if (!outputDrained)
                        stop("output_incomplete");
                }
                if (stopReason === null) {
                    termination = requestTermination();
                    if (termination === "failed")
                        stopReason = "tree_cleanup_failed";
                }
                else if (exitCode === null) {
                    await within(exited, undefined);
                    if (exitCode === null)
                        termination = "failed";
                }
                // Log process completion for security auditing
                if (child.pid) {
                    console.debug(`Proceso completado: PID=${child.pid}, exitCode=${exitCode}, razón=${stopReason}`);
                }
                return { exitCode, signal: child.signalCode, stopReason, termination, outputDrained };
            }
            finally {
                finished = true;
                clearTimeout(timeout);
                options.signal?.removeEventListener("abort", onAbort);
                child.unref();
            }
        },
    };
}
