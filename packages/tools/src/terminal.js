"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTerminal = createTerminal;
exports.writeToTerminal = writeToTerminal;
exports.resizeTerminal = resizeTerminal;
exports.sendSignalToTerminal = sendSignalToTerminal;
exports.getTerminalInfo = getTerminalInfo;
exports.listTerminals = listTerminals;
exports.closeTerminal = closeTerminal;
exports.killTerminalTree = killTerminalTree;
exports.createTerminalTools = createTerminalTools;
const bun_1 = require("bun");
const promises_1 = require("fs/promises");
const fs_1 = require("fs");
const path_1 = require("path");
// Session persistence
const SESSIONS_DIR = (0, path_1.join)(process.cwd(), ".sessions", "terminals");
let sessions = new Map();
/**
 * Initialize terminal system and session persistence
 */
async function initializeTerminalSystem() {
    try {
        await (0, promises_1.mkdir)(SESSIONS_DIR, { recursive: true });
        await loadSessions();
    }
    catch (error) {
        console.warn("Failed to initialize terminal sessions directory:", error);
    }
}
/**
 * Load persisted terminal sessions
 */
async function loadSessions() {
    try {
        const sessionFiles = await new Bun.Glob(`${SESSIONS_DIR}/*.json`).toArray();
        for (const file of sessionFiles) {
            try {
                const data = await (0, promises_1.readFile)(file, "utf-8");
                const session = JSON.parse(data);
                // Note: We can't restore the actual process, but we keep metadata
                sessions.set(session.id, {
                    ...session,
                    createdAt: new Date(session.createdAt),
                    process: null
                });
            }
            catch (err) {
                console.warn(`Failed to load terminal session ${file}:`, err);
            }
        }
    }
    catch (error) {
        console.warn("Failed to load terminal sessions:", error);
    }
}
/**
 * Persist a terminal session
 */
async function persistSession(session) {
    try {
        const filePath = (0, path_1.join)(SESSIONS_DIR, `${session.id}.json`);
        const sessionData = {
            id: session.id,
            cols: session.cols,
            rows: session.rows,
            cwd: session.cwd,
            shell: session.shell,
            createdAt: session.createdAt.toISOString()
        };
        await (0, promises_1.writeFile)(filePath, JSON.stringify(sessionData, null, 2));
    }
    catch (error) {
        console.warn(`Failed to persist terminal session ${session.id}:`, error);
    }
}
/**
 * Remove persisted session
 */
async function removePersistedSession(sessionId) {
    try {
        const filePath = (0, path_1.join)(SESSIONS_DIR, `${sessionId}.json`);
        if ((0, fs_1.existsSync)(filePath)) {
            await (0, promises_1.unlink)(filePath);
        }
    }
    catch (error) {
        console.warn(`Failed to remove persisted session ${sessionId}:`, error);
    }
}
/**
 * Get the default shell for the current platform
 */
function getDefaultShell() {
    if (process.platform === "win32") {
        return process.env.COMSPEC || "cmd.exe";
    }
    return process.env.SHELL || "/bin/sh";
}
/**
 * Create a new terminal PTY session
 */
async function createTerminal(options = {}) {
    const { cols = 80, rows = 24, cwd = process.cwd(), shell = getDefaultShell(), env = process.env, timeoutMs = 30000 } = options;
    // Generate unique session ID
    const sessionId = `term_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
    // Spawn the terminal process using Bun's PTY capabilities
    const subprocess = (0, bun_1.spawn)({
        cmd: [shell],
        cwd,
        env,
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
    });
    const session = {
        id: sessionId,
        process: subprocess,
        cols,
        rows,
        cwd,
        shell,
        createdAt: new Date()
    };
    // Store session in memory
    sessions.set(sessionId, session);
    // Persist session metadata
    await persistSession(session);
    // Handle process termination
    process.exited.then(async () => {
        sessions.delete(sessionId);
        await removePersistedSession(sessionId);
    }).catch(() => {
        // Ignore errors in cleanup
    });
    // Implement timeout if specified
    if (timeoutMs > 0) {
        setTimeout(async () => {
            if (sessions.has(sessionId) && session.process) {
                try {
                    subprocess.kill();
                }
                catch (error) {
                    console.warn(`Failed to kill timed out terminal ${sessionId}:`, error);
                }
            }
        }, timeoutMs);
    }
    return session;
}
/**
 * Write data to terminal session
 */
async function writeToTerminal(sessionId, data) {
    const session = sessions.get(sessionId);
    if (!session) {
        throw new Error(`Terminal session ${sessionId} not found`);
    }
    if (!session.process) {
        throw new Error(`Terminal session ${sessionId} has been terminated`);
    }
    session.process.stdin?.write(data);
}
/**
 * Resize terminal session
 */
async function resizeTerminal(sessionId, options) {
    const session = sessions.get(sessionId);
    if (!session) {
        throw new Error(`Terminal session ${sessionId} not found`);
    }
    // Update session dimensions
    session.cols = options.cols;
    session.rows = options.rows;
    // Persist updated session
    await persistSession(session);
    // Note: Actual PTY resizing would happen at the OS level
    // Bun's spawn doesn't currently expose resize API, so we're updating metadata only
    // In a full implementation, we would use platform-specific APIs here
}
/**
 * Send signal to terminal session
 */
async function sendSignalToTerminal(sessionId, signal) {
    const session = sessions.get(sessionId);
    if (!session) {
        throw new Error(`Terminal session ${sessionId} not found`);
    }
    if (!session.process) {
        throw new Error(`Terminal session ${sessionId} has been terminated`);
    }
    try {
        // Handle special signals
        if (signal === "SIGINT" || signal === "interrupt") {
            // On Windows, we'd send Ctrl+C differently
            if (process.platform === "win32") {
                // Windows requires special handling for Ctrl+C
                session.process.stdin?.write("\x03");
            }
            else {
                session.process.kill(2); // SIGINT
            }
        }
        else if (signal === "SIGTERM") {
            session.process.kill(15);
        }
        else if (signal === "SIGKILL") {
            session.process.kill(9);
        }
        else {
            // Try to send as numeric signal
            const signalNum = parseInt(signal);
            if (!isNaN(signalNum)) {
                session.process.kill(signalNum);
            }
            else {
                throw new Error(`Unsupported signal: ${signal}`);
            }
        }
    }
    catch (error) {
        throw new Error(`Failed to send signal ${signal} to terminal ${sessionId}: ${error}`);
    }
}
/**
 * Get terminal session info
 */
async function getTerminalInfo(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) {
        return null;
    }
    const { process, ...info } = session;
    return info;
}
/**
 * List all active terminal sessions
 */
async function listTerminals() {
    return Array.from(sessions.values()).map(({ process, ...info }) => info);
}
/**
 * Close terminal session
 */
async function closeTerminal(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) {
        throw new Error(`Terminal session ${sessionId} not found`);
    }
    try {
        if (session.process) {
            session.process.kill(9); // SIGKILL
        }
    }
    catch (error) {
        // Ignore errors when killing process
    }
    sessions.delete(sessionId);
    await removePersistedSession(sessionId);
}
/**
 * Kill entire process tree for a terminal session
 */
async function killTerminalTree(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) {
        throw new Error(`Terminal session ${sessionId} not found`);
    }
    // On Unix-like systems, we would send signal to process group
    // On Windows, we'd need to enumerate child processes
    // For now, we just kill the main process
    try {
        if (session.process) {
            // Try graceful termination first
            session.process.kill(15); // SIGTERM
            // Wait a bit then force kill
            setTimeout(() => {
                try {
                    if (session.process) {
                        session.process.kill(9); // SIGKILL
                    }
                }
                catch (err) {
                    // Ignore errors
                }
            }, 5000);
        }
    }
    catch (error) {
        throw new Error(`Failed to kill terminal tree for ${sessionId}: ${error}`);
    }
    sessions.delete(sessionId);
    await removePersistedSession(sessionId);
}
// Initialize the terminal system
initializeTerminalSystem().catch(console.error);
// Cleanup on exit
process.on("exit", () => {
    // Kill all terminal processes
    for (const session of sessions.values()) {
        try {
            if (session.process) {
                session.process.kill(9);
            }
        }
        catch (error) {
            // Ignore errors during cleanup
        }
    }
});
// Create terminal tools interface for backward compatibility
function createTerminalTools() {
    return {
        tools: terminalTools(),
        close: async () => {
            // Close all terminal sessions on cleanup
            const terminals = await listTerminals();
            for (const terminal of terminals) {
                try {
                    await closeTerminal(terminal.id);
                }
                catch (error) {
                    console.warn(`Failed to close terminal ${terminal.id}:`, error);
                }
            }
        }
    };
}
