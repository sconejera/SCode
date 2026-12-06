#!/usr/bin/env bun
// Debug security restriction issue

import { PolicyEngine } from "./packages/core/src/policy";
import type { PolicyConfig } from "./packages/core/src/policies/types";
import { Tool, ToolCall } from "./packages/core/src/contracts";

console.log("=== DEBUGGING SECURITY RESTRICTION ===\n");

// Create test configuration
const testConfig: PolicyConfig = {
  defaultPermission: "prompt",
  workspaceScope: {
    allowedPaths: [],
    blockedPaths: []
  },
  terminalTools: {
    terminal_write: "prompt"
  },
  gitTools: {},
  webSearchTools: {},
  filesystemTools: {},
  browserTools: {},
  securityRules: {
    restrictToFileSystem: false,
    restrictedCommands: ["rm -rf", "sudo", "chmod"],
    restrictOutboundNetwork: false,
    allowLocalhost: true
  }
};

const engine = new PolicyEngine(testConfig);

console.log("--- Testing security restriction ---");
const restrictedTerminalTool: Tool = {
  name: "terminal_write",
  description: "Write to terminal",
  effect: "process",
  schema: {},
  run: async () => ({ ok: true, output: null })
};
const restrictedTerminalCall: ToolCall = { id: "test", name: "terminal_write", args: { command: "rm -rf /" } };

console.log("Tool name:", restrictedTerminalTool.name);
console.log("Tool effect:", restrictedTerminalTool.effect);
console.log("Command arg:", restrictedTerminalCall.args.command);
console.log("Restricted commands:", testConfig.securityRules.restrictedCommands);

// Test the security check directly
const securityResult = engine['checkSecurityRules'](restrictedTerminalTool, restrictedTerminalCall);
console.log("Direct security check result:", securityResult);

// Test full evaluation
const restrictedPermission = engine.evaluate(restrictedTerminalTool, restrictedTerminalCall);
console.log(`Full evaluation result: ${restrictedPermission} (expected: deny)`);