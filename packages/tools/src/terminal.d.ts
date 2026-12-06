import type { SubprocessPromise } from "bun";
export interface TerminalSession {
    id: string;
    process: SubprocessPromise;
    cols: number;
    rows: number;
    cwd?: string;
    shell?: string;
    createdAt: Date;
}
export interface TerminalOptions {
    cols?: number;
    rows?: number;
    cwd?: string;
    shell?: string;
    env?: Record<string, string>;
    timeoutMs?: number;
}
export interface ResizeOptions {
    cols: number;
    rows: number;
}
/**
 * Create a new terminal PTY session
 */
export declare function createTerminal(options?: TerminalOptions): Promise<TerminalSession>;
/**
 * Write data to terminal session
 */
export declare function writeToTerminal(sessionId: string, data: string | Buffer): Promise<void>;
/**
 * Resize terminal session
 */
export declare function resizeTerminal(sessionId: string, options: ResizeOptions): Promise<void>;
/**
 * Send signal to terminal session
 */
export declare function sendSignalToTerminal(sessionId: string, signal: string): Promise<void>;
/**
 * Get terminal session info
 */
export declare function getTerminalInfo(sessionId: string): Promise<Omit<TerminalSession, 'process'> | null>;
/**
 * List all active terminal sessions
 */
export declare function listTerminals(): Promise<Array<Omit<TerminalSession, 'process'>>>;
/**
 * Close terminal session
 */
export declare function closeTerminal(sessionId: string): Promise<void>;
/**
 * Kill entire process tree for a terminal session
 */
export declare function killTerminalTree(sessionId: string): Promise<void>;
export interface TerminalOptions {
    cols?: number;
    rows?: number;
    cwd?: string;
    shell?: string;
    env?: Record<string, string>;
    timeoutMs?: number;
}
export interface ResizeOptions {
    cols: number;
    rows: number;
}
export declare function createTerminalTools(): {
    tools: any;
    close: () => Promise<void>;
};
