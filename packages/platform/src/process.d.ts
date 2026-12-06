import { type Termination } from "./process-lifecycle.ts";
export { runWindowsJob, windowsJobArgument } from "./windows-job.ts";
interface ProcessOptions {
    argv: readonly [string, ...string[]];
    cwd: string;
    env?: Record<string, string>;
    timeoutMs: number;
    signal?: AbortSignal;
    readOnlyFs?: boolean;
    maxProcesses?: number;
    allowedPaths?: string[];
    permissions?: {
        readFile?: boolean;
        writeFile?: boolean;
        network?: boolean;
        exec?: boolean;
    };
}
export declare function runPiped(options: ProcessOptions & {
    stdin?: string;
    maxOutputBytes: number;
}): Promise<{
    stdout: string;
    stderr: string;
    exitCode: number | null;
    signal: number | NodeJS.Signals | null;
    stopReason: ("aborted" | "timeout" | "output_limit" | "pipe_error" | "exit_error" | "output_incomplete" | "tree_cleanup_failed" | "security_violation") | null;
    termination: Termination;
    outputDrained: boolean;
}>;
export declare function startTerminal(options: ProcessOptions & {
    cols: number;
    rows: number;
    onData: (data: Uint8Array) => void;
}): {
    write: (data: string | Uint8Array) => number;
    resize: (cols: number, rows: number) => void;
    cancel: () => void;
    finished: Promise<{
        exitCode: number | null;
        signal: number | NodeJS.Signals | null;
        stopReason: ("aborted" | "timeout" | "output_limit" | "pipe_error" | "exit_error" | "output_incomplete" | "tree_cleanup_failed" | "security_violation") | null;
        termination: Termination;
        outputDrained: boolean;
    }>;
};
export declare function probeTerminal(cwd: string, signal: AbortSignal): Promise<{
    markerSeen: boolean;
    outputDrained: boolean;
    exitCode: number | null;
    signal: number | NodeJS.Signals | null;
    stopReason: ("aborted" | "timeout" | "output_limit" | "pipe_error" | "exit_error" | "output_incomplete" | "tree_cleanup_failed" | "security_violation") | null;
    termination: Termination;
}>;
export declare function terminalProbeHealthy(pty: Awaited<ReturnType<typeof probeTerminal>>): boolean;
