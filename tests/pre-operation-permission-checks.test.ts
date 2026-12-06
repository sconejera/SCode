import { describe, it, expect, beforeEach } from "bun:test";
import { PermissionManager } from "../packages/core/src/PermissionManager";
import type { Tool, ToolCall } from "../packages/core/src/contracts";
import type { PolicyConfig } from "../packages/core/src/permissions/types/index.ts";

describe("Permission Verification Before Operations", () => {
  let permissionManager: PermissionManager;
  let restrictiveConfig: PolicyConfig;

  beforeEach(() => {
    // Create a restrictive policy configuration for testing
    restrictiveConfig = {
      defaultPermission: 'deny',
      workspaceScope: {
        allowedPaths: ['${workspace}/**'],
        blockedPaths: ['${workspace}/node_modules/**', '${workspace}/.git/**', '${workspace}/secrets/**']
      },
      terminalTools: {
        terminal_create: 'prompt',
        terminal_write: 'allow',
        terminal_read: 'allow',
        terminal_resize: 'deny',
        terminal_destroy: 'prompt'
      },
      gitTools: {
        git_clone: 'allow',
        git_commit: 'prompt',
        git_push: 'prompt',
        git_pull: 'allow',
        git_checkout: 'allow',
        git_branch: 'allow',
        git_status: 'allow',
        git_log: 'allow',
        git_diff: 'allow',
        git_add: 'prompt',
        git_reset: 'deny'
      },
      webSearchTools: {
        web_search: 'allow',
        web_scrape: 'prompt'
      },
      filesystemTools: {
        read_file: 'allow',
        write_file: 'prompt',
        delete_file: 'deny',
        list_files: 'allow',
        create_directory: 'prompt',
        delete_directory: 'deny',
        move_file: 'prompt',
        copy_file: 'allow',
        file_info: 'allow'
      },
      browserTools: {
        browser_open: 'prompt',
        browser_navigate: 'allow',
        browser_click: 'prompt',
        browser_input: 'prompt',
        browser_extract: 'allow',
        browser_screenshot: 'allow',
        browser_close: 'allow'
      },
      securityRules: {
        restrictToFileSystem: true,
        restrictedCommands: ['rm -rf /', 'format'],
        restrictOutboundNetwork: true,
        allowLocalhost: true
      }
    };

    permissionManager = new PermissionManager(restrictiveConfig);
  });

  describe("Pre-operation Permission Checks", () => {
    it("should deny operations with explicit deny permissions", () => {
      const fsTool: Tool = {
        name: "delete_file",
        description: "Delete a file",
        effect: "write",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const fsCall: ToolCall = {
        id: "fs-1",
        name: "delete_file",
        args: {
          path: "/workspace/src/file.ts"
        }
      };

      const result = permissionManager.checkPermission(fsTool, fsCall);
      expect(result).toBe('deny');
    });

    it("should prompt for operations requiring explicit approval", () => {
      const fsTool: Tool = {
        name: "write_file",
        description: "Write to a file",
        effect: "write",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const fsCall: ToolCall = {
        id: "fs-2",
        name: "write_file",
        args: {
          path: "/workspace/src/file.ts",
          content: "test content"
        }
      };

      const result = permissionManager.checkPermission(fsTool, fsCall);
      expect(result).toBe('prompt');
    });

    it("should allow operations with explicit allow permissions", () => {
      const fsTool: Tool = {
        name: "read_file",
        description: "Read a file",
        effect: "read",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const fsCall: ToolCall = {
        id: "fs-3",
        name: "read_file",
        args: {
          path: "/workspace/src/file.ts"
        }
      };

      const result = permissionManager.checkPermission(fsTool, fsCall);
      expect(result).toBe('allow');
    });

    it("should deny operations with restricted commands", () => {
      const terminalTool: Tool = {
        name: "terminal_write",
        description: "Write to terminal",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const terminalCall: ToolCall = {
        id: "term-1",
        name: "terminal_write",
        args: {
          command: "rm -rf /"
        }
      };

      const result = permissionManager.checkPermission(terminalTool, terminalCall);
      expect(result).toBe('deny');
    });

    it("should respect default deny policy for unspecified operations", () => {
      const customTool: Tool = {
        name: "custom_operation",
        description: "Custom operation",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const customCall: ToolCall = {
        id: "custom-1",
        name: "custom_operation",
        args: {}
      };

      // With defaultPermission set to 'deny', unspecified operations should be denied
      const result = permissionManager.checkPermission(customTool, customCall);
      expect(result).toBe('deny');
    });
  });

  describe("Context-aware Permission Checks", () => {
    it("should consider operation context for permission decisions", () => {
      // Test that context information is used in permission decisions
      const gitTool: Tool = {
        name: "git_commit",
        description: "Commit changes",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const gitCall: ToolCall = {
        id: "git-1",
        name: "git_commit",
        args: {
          message: "Test commit",
          repository: "/workspace/.git"
        }
      };

      const result = permissionManager.checkPermission(gitTool, gitCall);
      expect(result).toBe('prompt'); // Should prompt based on config
    });

    it("should deny dangerous commands even with proper tool permissions", () => {
      const terminalTool: Tool = {
        name: "terminal_write",
        description: "Write to terminal",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const terminalCall: ToolCall = {
        id: "term-2",
        name: "terminal_write",
        args: {
          command: "rm -rf /"
        }
      };

      // Even though terminal_write might be allowed, the specific command is restricted
      const result = permissionManager.checkPermission(terminalTool, terminalCall);
      expect(result).toBe('deny');
    });
  });
});