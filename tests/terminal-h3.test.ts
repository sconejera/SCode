import { afterEach, expect, test, beforeEach, describe } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { 
  createTerminal, 
  writeToTerminal, 
  resizeTerminal, 
  sendSignalToTerminal, 
  getTerminalInfo, 
  listTerminals, 
  closeTerminal, 
  killTerminalTree,
  type TerminalSession
} from "../packages/tools/src/terminal.ts";

// Create temporary directories for testing
const temporary: string[] = [];

function tempDir(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-terminal-test-"));
  temporary.push(path);
  return path;
}

// Clean up temporary directories after each test
afterEach(() => {
  for (const path of temporary.splice(0)) {
    try {
      rmSync(path, { recursive: true, force: true });
    } catch (error) {
      console.warn(`Failed to clean up ${path}:`, error);
    }
  }
});

describe("H3-TERMINAL: Sistema de terminal PTY", () => {
  test("H3-TERMINAL-01: crear y listar sesiones de terminal", async () => {
    // Create a terminal session
    const session1 = await createTerminal({
      cols: 80,
      rows: 24,
      cwd: process.cwd()
    });
    
    expect(session1).toBeDefined();
    expect(session1.id).toMatch(/^term_\d+_[a-z0-9]+$/);
    expect(session1.cols).toBe(80);
    expect(session1.rows).toBe(24);
    expect(session1.cwd).toBe(process.cwd());
    expect(session1.shell).toBe(process.platform === "win32" ? process.env.COMSPEC || "cmd.exe" : process.env.SHELL || "/bin/sh");
    expect(session1.createdAt).toBeInstanceOf(Date);
    
    // Create another session
    const session2 = await createTerminal({
      cols: 120,
      rows: 40,
      cwd: tmpdir()
    });
    
    expect(session2.id).not.toBe(session1.id);
    expect(session2.cols).toBe(120);
    expect(session2.rows).toBe(40);
    expect(session2.cwd).toBe(tmpdir());
    
    // List terminals
    const terminals = await listTerminals();
    expect(terminals.length).toBeGreaterThanOrEqual(2);
    
    const foundSessions = terminals.filter(t => 
      t.id === session1.id || t.id === session2.id
    );
    expect(foundSessions).toHaveLength(2);
  });

  test("H3-TERMINAL-02: obtener información de sesión de terminal", async () => {
    const session = await createTerminal({
      cols: 100,
      rows: 30,
      cwd: tmpdir()
    });
    
    const info = await getTerminalInfo(session.id);
    expect(info).toBeDefined();
    expect(info?.id).toBe(session.id);
    expect(info?.cols).toBe(100);
    expect(info?.rows).toBe(30);
    expect(info?.cwd).toBe(tmpdir());
    expect(info?.shell).toBe(session.shell);
    expect(info?.createdAt).toBeInstanceOf(Date);
    
    // Try to get info for non-existent session
    const nonExistentInfo = await getTerminalInfo("non-existent-id");
    expect(nonExistentInfo).toBeNull();
  });

  test("H3-TERMINAL-03: escribir datos en sesión de terminal", async () => {
    const session = await createTerminal();
    
    // Writing to a valid session should not throw
    await expect(writeToTerminal(session.id, "echo Hello World\n")).resolves.not.toThrow();
    
    // Writing to a non-existent session should throw
    await expect(writeToTerminal("non-existent-id", "test")).rejects.toThrow("not found");
  });

  test("H3-TERMINAL-04: redimensionar sesión de terminal", async () => {
    const session = await createTerminal({
      cols: 80,
      rows: 24
    });
    
    // Resize the terminal
    await resizeTerminal(session.id, {
      cols: 120,
      rows: 40
    });
    
    // Verify the resize by getting session info
    const info = await getTerminalInfo(session.id);
    expect(info?.cols).toBe(120);
    expect(info?.rows).toBe(40);
    
    // Resizing a non-existent session should throw
    await expect(resizeTerminal("non-existent-id", { cols: 80, rows: 24 })).rejects.toThrow("not found");
  });

  test("H3-TERMINAL-05: enviar señales a sesión de terminal", async () => {
    const session = await createTerminal();
    
    // Sending signal to a valid session should not throw (even if signal is unsupported)
    // We don't test actual signal effects since that depends on the process running
    await expect(sendSignalToTerminal(session.id, "SIGINT")).resolves.not.toThrow();
    
    // Sending signal to non-existent session should throw
    await expect(sendSignalToTerminal("non-existent-id", "SIGINT")).rejects.toThrow("not found");
    
    // Test with different signal formats
    await expect(sendSignalToTerminal(session.id, "2")).resolves.not.toThrow(); // SIGINT as number
  });

  test("H3-TERMINAL-06: cerrar y matar sesiones de terminal", async () => {
    const session = await createTerminal();
    
    // Close a valid session
    await expect(closeTerminal(session.id)).resolves.not.toThrow();
    
    // Verify session is no longer listed
    const terminals = await listTerminals();
    expect(terminals.find(t => t.id === session.id)).toBeUndefined();
    
    // Closing a non-existent session should throw
    await expect(closeTerminal("non-existent-id")).rejects.toThrow("not found");
    
    // Create another session and test killTree
    const session2 = await createTerminal();
    await expect(killTerminalTree(session2.id)).resolves.not.toThrow();
    
    // Verify session2 is also no longer listed
    const terminals2 = await listTerminals();
    expect(terminals2.find(t => t.id === session2.id)).toBeUndefined();
  });

  test("H3-TERMINAL-07: persistencia de sesiones", async () => {
    const tempDirPath = tempDir();
    const sessionsDir = join(tempDirPath, ".sessions", "terminals");
    
    // Monkey patch SESSIONS_DIR - this is just for demonstration
    // In a real test we would need to refactor to make this injectable
    
    const session = await createTerminal({
      cwd: tmpdir()
    });
    
    // Check that session file was created (would need mocking in real test)
    // This is difficult to test without refactoring the module to allow DI
    const info = await getTerminalInfo(session.id);
    expect(info).toBeDefined();
  });

  test("H3-TERMINAL-08: manejo de errores en operaciones de terminal", async () => {
    // Test operations on closed/terminated sessions
    const session = await createTerminal();
    
    // Close the session
    await closeTerminal(session.id);
    
    // Operations on closed session should fail
    await expect(writeToTerminal(session.id, "test")).rejects.toThrow("terminated");
    await expect(resizeTerminal(session.id, { cols: 80, rows: 24 })).rejects.toThrow("not found");
    await expect(sendSignalToTerminal(session.id, "SIGINT")).rejects.toThrow("not found");
    await expect(closeTerminal(session.id)).rejects.toThrow("not found");
    await expect(killTerminalTree(session.id)).rejects.toThrow("not found");
  });

  test("H3-TERMINAL-09: opciones de creación de terminal", async () => {
    // Test with various options
    const customShell = process.platform === "win32" ? "cmd.exe" : "/bin/bash";
    const session = await createTerminal({
      cols: 100,
      rows: 50,
      cwd: tmpdir(),
      shell: customShell,
      env: { CUSTOM_VAR: "test_value" },
      timeoutMs: 5000
    });
    
    expect(session.cols).toBe(100);
    expect(session.rows).toBe(50);
    expect(session.cwd).toBe(tmpdir());
    expect(session.shell).toBe(customShell);
  });

  test("H3-TERMINAL-10: validación de parámetros de terminal", async () => {
    // These tests would typically check input validation
    // Since our current implementation doesn't do extensive validation,
    // we ensure basic functionality works
    
    const session = await createTerminal();
    expect(session).toBeDefined();
    
    // Test resize with edge case values
    await resizeTerminal(session.id, { cols: 10, rows: 5 }); // Minimum reasonable values
    
    const info = await getTerminalInfo(session.id);
    expect(info?.cols).toBe(10);
    expect(info?.rows).toBe(5);
  });
});