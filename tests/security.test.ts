import { expect, test } from "bun:test";
import { mkdirSync as nodeMkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, symlinkSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashBytes, workspacePath, readWorkspaceFile, replaceFile } from "../packages/tools/src/filesystem.ts";

function createTestWorkspace() {
  const directory = realpathSync.native(mkdtempSync(join(tmpdir(), "scode-security-test-")));
  const root = join(directory, "workspace");
  nodeMkdirSync(root, { recursive: true });
  return { root, directory, close: () => rmSync(directory, { recursive: true, force: true }) };
}

test("SEC-01: Path traversal protection", () => {
  const { root, close } = createTestWorkspace();
  try {
    // Create test files
    writeFileSync(join(root, "valid.txt"), "content");
    nodeMkdirSync(join(root, "sub/dir"), { recursive: true });
    writeFileSync(join(root, "sub/dir/file.txt"), "content");
    
    // Should allow valid paths to existing files
    expect(() => workspacePath(root, "valid.txt")).not.toThrow();
    expect(() => workspacePath(root, "sub/dir/file.txt")).not.toThrow();
    
    // Should reject absolute paths
    expect(() => workspacePath(root, "/etc/passwd")).toThrow();
    expect(() => workspacePath(root, "C:\\Windows\\system32\\cmd.exe")).toThrow();
    
    // Should reject traversal attempts
    expect(() => workspacePath(root, "../outside.txt")).toThrow();
    expect(() => workspacePath(root, "sub/../../../etc/passwd")).toThrow();
    
    // Should reject invalid characters
    expect(() => workspacePath(root, "\x00null.txt")).toThrow();
  } finally {
    close();
  }
});

test("SEC-02: Symbolic link containment", () => {
  const { root, directory, close } = createTestWorkspace();
  try {
    // Create a file outside the workspace
    const outsideDir = join(directory, "outside");
    nodeMkdirSync(outsideDir);
    writeFileSync(join(outsideDir, "secret.txt"), "secret");
    
    // Create a symlink pointing outside
    const symlinkPath = join(root, "link-to-outside");
    symlinkSync(outsideDir, symlinkPath, process.platform === "win32" ? "junction" : "dir");
    
    // Should reject accessing files through symlinks that point outside
    expect(() => workspacePath(root, "link-to-outside/secret.txt")).toThrow();
  } finally {
    close();
  }
});

test("SEC-03: Sensitive path protection", () => {
  const { root, close } = createTestWorkspace();
  try {
    // Should reject paths to sensitive system files
    expect(() => workspacePath(root, "../../../etc/passwd")).toThrow();
    expect(() => workspacePath(root, "../../../../Windows/System32/config/SAM")).toThrow();
    
    // Create a file that mimics a sensitive path within workspace (should be allowed)
    const fakeSensitive = join(root, "my-etc", "passwd");
    nodeMkdirSync(join(root, "my-etc"), { recursive: true });
    writeFileSync(fakeSensitive, "fake content");
    expect(() => workspacePath(root, "my-etc/passwd")).not.toThrow();
  } finally {
    close();
  }
});

test("SEC-04: TOCTOU protection", () => {
  const { root, close } = createTestWorkspace();
  try {
    const filePath = join(root, "test.txt");
    writeFileSync(filePath, "initial content");
    
    // Should work normally for unchanged files
    expect(() => workspacePath(root, "test.txt")).not.toThrow();
    
    // Note: Testing actual TOCTOU would require file modification during validation,
    // which is difficult to simulate in a test without race conditions
  } finally {
    close();
  }
});

test("SEC-05: Secure file operations", () => {
  const { root, directory, close } = createTestWorkspace();
  try {
    const filePath = "test.txt";
    const fullPath = join(root, filePath);
    writeFileSync(fullPath, "initial content");
    
    // Should allow reading files within workspace
    expect(() => readWorkspaceFile(root, filePath)).not.toThrow();
    
    // Should reject reading symlinks pointing outside
    const outside = join(directory, "outside");
    nodeMkdirSync(outside);
    writeFileSync(join(outside, "outside.txt"), "outside content");
    symlinkSync(outside, join(root, "outside-link"), process.platform === "win32" ? "junction" : "dir");
    expect(() => readWorkspaceFile(root, "outside-link/outside.txt")).toThrow();
  } finally {
    close();
  }
});

test("SEC-07: Path validation utility", () => {
  const { root, close } = createTestWorkspace();
  try {
    // Create test structure
    nodeMkdirSync(join(root, "a/b/c/d/e/f"), { recursive: true });
    writeFileSync(join(root, "a/b/c/d/e/f/g.txt"), "content");
    writeFileSync(join(root, "safe.txt"), "content");
    
    // Should validate safe paths
    expect(() => workspacePath(root, "safe.txt")).not.toThrow();
    expect(() => workspacePath(root, "a/b/c/d/e/f/g.txt")).not.toThrow();
    
    // Should reject unsafe paths
    expect(() => workspacePath(root, "../unsafe.txt")).toThrow();
    expect(() => workspacePath(root, "/etc/passwd")).toThrow();
  } finally {
    close();
  }
});

test("SEC-08: File operation security", () => {
  const { root, close } = createTestWorkspace();
  try {
    const filePath = "test.txt";
    const fullPath = join(root, filePath);
    writeFileSync(fullPath, "initial");
    
    // Test replaceFile security
    const hash = hashBytes(Buffer.from("initial"));
    const newContent = Buffer.from("updated");
    
    // Should allow valid replacements
    expect(() => replaceFile(root, filePath, hash, newContent)).not.toThrow();
    
    // Verify content was updated
    const updatedContent = readFileSync(fullPath, "utf-8");
    expect(updatedContent).toBe("updated");
  } finally {
    close();
  }
});
