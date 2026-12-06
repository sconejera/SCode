type StopReason = "aborted" | "timeout" | "output_limit" | "pipe_error" | "exit_error" | "output_incomplete" | "tree_cleanup_failed" | "security_violation";
export type Termination = "none" | "tree_requested" | "direct_only" | "failed";
export declare function supervise(child: Pick<Bun.Subprocess, "exited" | "signalCode" | "unref" | "pid">, options: {
    timeoutMs: number;
    signal?: AbortSignal;
}, terminate: (rootExited: boolean) => Termination): {
    stop: (reason: StopReason) => void;
    stopped: AbortSignal;
    finish(output: Promise<boolean>): Promise<{
        exitCode: number | null;
        signal: number | NodeJS.Signals | null;
        stopReason: StopReason | null;
        termination: Termination;
        outputDrained: boolean;
    }>;
};
export {};
