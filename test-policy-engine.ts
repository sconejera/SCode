#!/usr/bin/env bun
// Test to verify the fixed PolicyEngine works correctly

import { PolicyEngine } from "./packages/core/src/policy";
import type { PolicyConfig } from "./packages/core/src/permissions/types/index.ts";
import { Tool, ToolCall } from "./packages/core/src/contracts";

// Create a basic policy configuration for testing
const testConfig: PolicyConfig = {
  defaultPermission: "deny",
  workspaceScope: {
    allowedPaths: [],
    blockedPaths: []
  },
  terminalTools: {
    terminal_create: "allow",
    terminal_write: "allow",
    terminal_read: "allow",
    terminal_resize: "deny",
    terminal_destroy: "deny"
  },
  gitTools: {
    git_clone: "allow",
    git_commit: "prompt",
    git_push: "deny",
    git_pull: "allow",
    git_checkout: "allow",
    git_branch: "allow",
    git_status: "allow",
    git_log: "allow",
    git_diff: "allow",
    git_add: "allow",
    git_reset: "prompt"
  },
  webSearchTools: {
    web_search: "allow",
    web_scrape: "prompt"
  },
  filesystemTools: {
    read_file: "allow",
    write_file: "prompt",
    delete_file: "deny",
    list_files: "allow",
    create_directory: "prompt",
    delete_directory: "deny",
    move_file: "prompt",
    copy_file: "allow",
    file_info: "allow"
  },
  browserTools: {
    browser_open: "allow",
    browser_navigate: "allow",
    browser_click: "prompt",
    browser_input: "prompt",
    browser_extract: "allow",
    browser_screenshot: "allow",
    browser_close: "allow"
  },
  securityRules: {
    restrictToFileSystem: false,
    restrictedCommands: ["rm -rf", "sudo", "chmod"],
    restrictOutboundNetwork: false,
    allowLocalhost: true
  }
};

// Test the PolicyEngine
console.log("Testing PolicyEngine...");

const engine = new PolicyEngine(testConfig);

// Test 1: Filesystem read tools
console.log("\n=== Testing Filesystem Read Tools ===");
const readFileTool: Tool = {
  name: "read_file",
  description: "Read a file",
  effect: "read",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const readFileCall: ToolCall = {
  id: "test-1",
  name: "read_file",
  args: { path: "/test/file.txt" }
};

const readFilePermission = engine.evaluate(readFileTool, readFileCall);
console.log(`read_file permission: ${readFilePermission} (expected: allow)`);

// Test 2: Filesystem write tools
console.log("\n=== Testing Filesystem Write Tools ===");
const writeFileTool: Tool = {
  name: "write_file",
  description: "Write a file",
  effect: "write",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const writeFileCall: ToolCall = {
  id: "test-2",
  name: "write_file",
  args: { path: "/test/file.txt", content: "test content" }
};

const writeFilePermission = engine.evaluate(writeFileTool, writeFileCall);
console.log(`write_file permission: ${writeFilePermission} (expected: prompt)`);

// Test 3: Terminal tools
console.log("\n=== Testing Terminal Tools ===");
const terminalCreateTool: Tool = {
  name: "terminal_create",
  description: "Create terminal",
  effect: "process",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const terminalCreateCall: ToolCall = {
  id: "test-3",
  name: "terminal_create",
  args: {}
};

const terminalCreatePermission = engine.evaluate(terminalCreateTool, terminalCreateCall);
console.log(`terminal_create permission: ${terminalCreatePermission} (expected: allow)`);

// Test 4: Git tools
console.log("\n=== Testing Git Tools ===");
const gitCloneTool: Tool = {
  name: "git_clone",
  description: "Clone repository",
  effect: "process",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const gitCloneCall: ToolCall = {
  id: "test-4",
  name: "git_clone",
  args: { repository: "https://github.com/test/repo.git" }
};

const gitClonePermission = engine.evaluate(gitCloneTool, gitCloneCall);
console.log(`git_clone permission: ${gitClonePermission} (expected: allow)`);

// Test 5: Web search tools
console.log("\n=== Testing Web Search Tools ===");
const webSearchTool: Tool = {
  name: "web_search",
  description: "Search the web",
  effect: "network",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const webSearchCall: ToolCall = {
  id: "test-5",
  name: "web_search",
  args: { query: "test query" }
};

const webSearchPermission = engine.evaluate(webSearchTool, webSearchCall);
console.log(`web_search permission: ${webSearchPermission} (expected: allow)`);

// Test 6: Browser tools
console.log("\n=== Testing Browser Tools ===");
const browserOpenTool: Tool = {
  name: "browser_open",
  description: "Open browser",
  effect: "delegate",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const browserOpenCall: ToolCall = {
  id: "test-6",
  name: "browser_open",
  args: { url: "https://example.com" }
};

const browserOpenPermission = engine.evaluate(browserOpenTool, browserOpenCall);
console.log(`browser_open permission: ${browserOpenPermission} (expected: allow)`);

// Test 7: Default permission fallback (unknown tool with unknown effect)
console.log("\n=== Testing Default Permission (Unknown Effect) ===");
const unknownTool: Tool = {
  name: "unknown_tool",
  description: "Unknown tool",
  effect: "unknown" as any, // Cast to any since "unknown" is not in the enum
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const unknownCall: ToolCall = {
  id: "test-7",
  name: "unknown_tool",
  args: {}
};

const unknownPermission = engine.evaluate(unknownTool, unknownCall);
console.log(`unknown_tool permission: ${unknownPermission} (expected: deny)`);

// Test 8: Effect-based permission (known effect but not matching specific tool)
console.log("\n=== Testing Effect-Based Permissions ===");
const customReadTool: Tool = {
  name: "custom_read_tool",
  description: "Custom read tool",
  effect: "read",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const customReadCall: ToolCall = {
  id: "test-8",
  name: "custom_read_tool",
  args: { path: "/test/file.txt" }
};

const customReadPermission = engine.evaluate(customReadTool, customReadCall);
console.log(`custom_read_tool permission: ${customReadPermission} (expected: allow based on read_file rule)`);

// Test 9: Hyphen vs underscore consistency
console.log("\n=== Testing Naming Consistency ===");
const readFileSyncTool: Tool = {
  name: "read-file", // with hyphen
  description: "Read a file",
  effect: "read",
  schema: {},
  run: async () => ({ ok: true, output: null })
};

const readFileSyncCall: ToolCall = {
  id: "test-9",
  name: "read-file",
  args: { path: "/test/file.txt" }
};

const readFileSyncPermission = engine.evaluate(readFileSyncTool, readFileSyncCall);
console.log(`read-file permission: ${readFileSyncPermission} (should match read_file rules)`);

console.log("\nPolicyEngine tests completed.");