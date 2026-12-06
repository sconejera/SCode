#!/usr/bin/env bun
// Debug hyphen issue

import { PolicyEngine } from "./packages/core/src/policy";
import type { PolicyConfig } from "./packages/core/src/permissions/types/index.ts";
import { Tool, ToolCall } from "./packages/core/src/contracts";

console.log("=== DEBUGGING HYPHEN ISSUE ===\n");

// Create test configuration
const testConfig: PolicyConfig = {
  defaultPermission: "deny",
  workspaceScope: {
    allowedPaths: [],
    blockedPaths: []
  },
  terminalTools: {
    terminal_create: "allow"
  },
  gitTools: {},
  webSearchTools: {},
  filesystemTools: {
    read_file: "allow",
    write_file: "prompt"
  },
  browserTools: {},
  securityRules: {
    restrictedCommands: ["rm -rf"],
    shellExecution: false
  }
};

const engine = new PolicyEngine(testConfig);

console.log("--- Testing read_file (underscore) ---");
const readFileTool: Tool = {
  name: "read_file",
  description: "Read a file",
  effect: "read",
  schema: {},
  run: async () => ({ ok: true, output: null })
};
const readFileCall: ToolCall = { id: "1", name: "read_file", args: { path: "/test.txt" } };

const readFilePermission = engine.evaluate(readFileTool, readFileCall);
console.log(`read_file permission: ${readFilePermission} (expected: allow)`);

// Debug the specific tool permission check
const specificPerm1 = engine['getSpecificToolPermission'](readFileTool, readFileCall);
console.log(`getSpecificToolPermission for read_file: ${specificPerm1}`);

console.log("\n--- Testing read-file (hyphen) ---");
const readFileHyphenTool: Tool = {
  name: "read-file",
  description: "Read a file",
  effect: "read",
  schema: {},
  run: async () => ({ ok: true, output: null })
};
const readFileHyphenCall: ToolCall = { id: "2", name: "read-file", args: { path: "/test.txt" } };

const readFileHyphenPermission = engine.evaluate(readFileHyphenTool, readFileHyphenCall);
console.log(`read-file permission: ${readFileHyphenPermission} (expected: allow)`);

// Debug the specific tool permission check
const specificPerm2 = engine['getSpecificToolPermission'](readFileHyphenTool, readFileHyphenCall);
console.log(`getSpecificToolPermission for read-file: ${specificPerm2}`);

// Debug the effect-based permission check
const effectPerm = engine['getEffectBasedPermission'](readFileHyphenTool, readFileHyphenCall);
console.log(`getEffectBasedPermission for read-file: ${effectPerm}`);

console.log("\n--- Checking filesystem ops list ---");
const fileOps = [
  'read_file', 'read-file', 'write_file', 'write-file', 'delete_file', 'delete-file',
  'list_files', 'list-files', 'create_directory', 'create-directory', 'delete_directory', 
  'delete-directory', 'move_file', 'move-file', 'copy_file', 'copy-file', 'file_info', 'file-info'
];

console.log("File ops includes read-file:", fileOps.includes("read-file"));
console.log("File ops includes read_file:", fileOps.includes("read_file"));