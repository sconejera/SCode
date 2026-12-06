import { spawn } from "bun";
import type { Subprocess } from "bun";
import { mkdir, writeFile, readFile, unlink } from "fs/promises";
import { existsSync } from "fs";
import { dirname, join } from "path";
import type { Tool } from "../../core/src/contracts";
import { ServiceLocator } from "../../core/src/ServiceLocator";
import type { PermissionRequest } from "../../core/src/types";

// Terminal session interface
export interface TerminalSession {
  id: string;
  process: Subprocess;
  cols: number;
  rows: number;
  cwd?: string;
  shell?: string;
  createdAt: Date;
}

// Terminal options
export interface TerminalOptions {
  cols?: number;
  rows?: number;
  cwd?: string;
  shell?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}

// Terminal resize options
export interface ResizeOptions {
  cols: number;
  rows: number;
}

// Session persistence
const SESSIONS_DIR = join(process.cwd(), ".sessions", "terminals");
let sessions: Map<string, TerminalSession> = new Map();

/**
 * Initialize terminal system and session persistence
 */
async function initializeTerminalSystem() {
  try {
    await mkdir(SESSIONS_DIR, { recursive: true });
    await loadSessions();
  } catch (error) {
    console.warn("Failed to initialize terminal sessions directory:", error);
  }
}

/**
 * Load persisted terminal sessions
 */
async function loadSessions() {
  try {
    // Use fs.readdir instead of Bun.Glob for better compatibility
    const { readdir } = await import("fs/promises");
    const files = await readdir(SESSIONS_DIR);
    const jsonFiles = files.filter(file => file.endsWith(".json"));
    
    for (const file of jsonFiles) {
      try {
        const filePath = join(SESSIONS_DIR, file);
        const data = await readFile(filePath, "utf-8");
        const session = JSON.parse(data);
        // Note: We can't restore the actual process, but we keep metadata
        sessions.set(session.id, {
          ...session,
          createdAt: new Date(session.createdAt),
          process: null as any
        });
      } catch (err) {
        console.warn(`Failed to load terminal session ${file}:`, err);
      }
    }
  } catch (error) {
    console.warn("Failed to load terminal sessions:", error);
  }
}

/**
 * Persist a terminal session
 */
async function persistSession(session: TerminalSession) {
  try {
    const filePath = join(SESSIONS_DIR, `${session.id}.json`);
    const sessionData = {
      id: session.id,
      cols: session.cols,
      rows: session.rows,
      cwd: session.cwd,
      shell: session.shell,
      createdAt: session.createdAt.toISOString()
    };
    await writeFile(filePath, JSON.stringify(sessionData, null, 2));
  } catch (error) {
    console.warn(`Failed to persist terminal session ${session.id}:`, error);
  }
}

/**
 * Remove persisted session
 */
async function removePersistedSession(sessionId: string) {
  try {
    const filePath = join(SESSIONS_DIR, `${sessionId}.json`);
    if (existsSync(filePath)) {
      await unlink(filePath);
    }
  } catch (error) {
    console.warn(`Failed to remove persisted session ${sessionId}:`, error);
  }
}

/**
 * Get the default shell for the current platform
 */
function getDefaultShell(): string {
  if (process.platform === "win32") {
    return process.env.COMSPEC || "cmd.exe";
  }
  return process.env.SHELL || "/bin/sh";
}

/**
 * Create a new terminal PTY session
 */
export async function createTerminal(options: TerminalOptions = {}): Promise<TerminalSession> {
  const {
    cols = 80,
    rows = 24,
    cwd = process.cwd(),
    shell = getDefaultShell(),
    env = process.env,
    timeoutMs = 30000
  } = options;

  // Check permissions for terminal creation using shared PermissionManager
  if (!hasPermission) {
    throw new Error("Permiso denegido para crear terminal en el directorio especificado.");
  }

  // Generate unique session ID
  const sessionId = `term_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
  
  // Spawn the terminal process using Bun's PTY capabilities
  const subprocess = spawn({
    cmd: [shell],
    cwd,
    env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });

  const session: TerminalSession = {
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
        } catch (error) {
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
export async function writeToTerminal(sessionId: string, data: string | Buffer): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Terminal session ${sessionId} not found`);
  }
  
  if (!session.process) {
    throw new Error(`Terminal session ${sessionId} has been terminated`);
  }
  
  // Check permissions for writing to terminal using shared PermissionManager
  if (!hasPermission) {
    throw new Error("Permiso denegido para escribir en terminal.");
  }
  
  session.process.stdin?.write(data);
}

/**
 * Resize terminal session
 */
export async function resizeTerminal(sessionId: string, options: ResizeOptions): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Terminal session ${sessionId} not found`);
  }
  
  // Check permissions for resizing terminal using shared PermissionManager
  if (!hasPermission) {
    throw new Error("Permiso denegido para redimensionar terminal.");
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
export async function sendSignalToTerminal(sessionId: string, signal: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Terminal session ${sessionId} not found`);
  }
  
  if (!session.process) {
    throw new Error(`Terminal session ${sessionId} has been terminated`);
  }
  
  // Check permissions for sending signal to terminal using shared PermissionManager
  if (!hasPermission) {
    throw new Error("Permiso denegido para enviar señal a terminal.");
  }
  
  try {
    // Handle special signals
    if (signal === "SIGINT" || signal === "interrupt") {
      // On Windows, we'd send Ctrl+C differently
      if (process.platform === "win32") {
        // Windows requires special handling for Ctrl+C
        session.process.stdin?.write("\x03");
      } else {
        session.process.kill(2); // SIGINT
      }
    } else if (signal === "SIGTERM") {
      session.process.kill(15);
    } else if (signal === "SIGKILL") {
      session.process.kill(9);
    } else {
      // Try to send as numeric signal
      const signalNum = parseInt(signal);
      if (!isNaN(signalNum)) {
        session.process.kill(signalNum);
      } else {
        throw new Error(`Unsupported signal: ${signal}`);
      }
    }
  } catch (error) {
    throw new Error(`Failed to send signal ${signal} to terminal ${sessionId}: ${error}`);
  }
}

/**
 * Get terminal session info
 */
export async function getTerminalInfo(sessionId: string): Promise<Omit<TerminalSession, 'process'> | null> {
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
export async function listTerminals(): Promise<Array<Omit<TerminalSession, 'process'>>> {
  return Array.from(sessions.values()).map(({ process, ...info }) => info);
}

/**
 * Close terminal session
 */
export async function closeTerminal(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Terminal session ${sessionId} not found`);
  }
  
  // Check permissions for closing terminal using shared PermissionManager
  if (!hasPermission) {
    throw new Error("Permiso denegido para cerrar terminal.");
  }
  
  try {
    if (session.process) {
      session.process.kill(9); // SIGKILL
    }
  } catch (error) {
    // Ignore errors when killing process
  }
  
  sessions.delete(sessionId);
  await removePersistedSession(sessionId);
}

/**
 * Kill entire process tree for a terminal session
 */
export async function killTerminalTree(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Terminal session ${sessionId} not found`);
  }
  
  // Check permissions for killing terminal tree using shared PermissionManager
  if (!hasPermission) {
    throw new Error("Permiso denegido para matar árbol de procesos de terminal.");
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
        } catch (err) {
          // Ignore errors
        }
      }, 5000);
    }
  } catch (error) {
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
    } catch (error) {
      // Ignore errors during cleanup
    }
  }
});

// Terminal options
export interface TerminalOptions {
  cols?: number;
  rows?: number;
  cwd?: string;
  shell?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}

// Terminal resize options
export interface ResizeOptions {
  cols: number;
  rows: number;
}

// Create terminal tools interface for backward compatibility
export function createTerminalTools() {
  return {
    tools: terminalTools(),
    close: async () => {
      // Close all terminal sessions on cleanup
      const terminals = await listTerminals();
      for (const terminal of terminals) {
        try {
          await closeTerminal(terminal.id);
        } catch (error) {
          console.warn(`Failed to close terminal ${terminal.id}:`, error);
        }
      }
    }
  };
}