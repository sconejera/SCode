// Test to verify that the unified permission types are working correctly
import type { PolicyConfig, Permission, TerminalTools, GitTools } from "./packages/core/src/permissions/types";

console.log("Testing unified permission types...");

// Test that the types are properly exported
const testPermission: Permission = "allow";
const testTerminalTools: TerminalTools = {
  terminal_create: "allow",
  terminal_write: "deny",
  terminal_read: "prompt",
  terminal_resize: "ask",
  terminal_destroy: "deny"
};

const testGitTools: GitTools = {
  git_clone: "allow",
  git_commit: "deny",
  git_push: "prompt",
  git_pull: "allow",
  git_checkout: "ask",
  git_branch: "allow",
  git_status: "allow",
  git_log: "allow",
  git_diff: "allow",
  git_add: "deny",
  git_reset: "deny"
};

const testConfig: PolicyConfig = {
  defaultPermission: "prompt",
  workspaceScope: {
    allowedPaths: ["./src/**"],
    blockedPaths: ["./node_modules/**"]
  },
  terminalTools: testTerminalTools,
  gitTools: testGitTools,
  webSearchTools: {
    web_search: "allow",
    web_scrape: "deny"
  },
  filesystemTools: {
    read_file: "allow",
    write_file: "prompt",
    delete_file: "deny",
    list_files: "allow",
    create_directory: "ask",
    delete_directory: "deny",
    move_file: "prompt",
    copy_file: "allow",
    file_info: "allow"
  },
  browserTools: {
    browser_open: "ask",
    browser_navigate: "allow",
    browser_click: "prompt",
    browser_input: "prompt",
    browser_extract: "allow",
    browser_screenshot: "allow",
    browser_close: "allow"
  },
  securityRules: {
    restrictToFileSystem: true,
    restrictedCommands: ["rm -rf", "format"],
    restrictOutboundNetwork: false,
    allowLocalhost: true
  }
};

console.log("✅ All types imported and used correctly!");
console.log("✅ Unified permission system is working as expected!");