import { describe, it, expect, beforeEach } from "bun:test";
import { PermissionManager } from "../packages/core/src/PermissionManager";
import type { Tool, ToolCall } from "../packages/core/src/contracts";
import type { PolicyConfig } from "../packages/core/src/permissions/types/index.ts";

describe("Tool Implementation Permission Verification", () => {
  let permissionManager: PermissionManager;
  let defaultConfig: PolicyConfig;

  beforeEach(() => {
    defaultConfig = {
      defaultPermission: 'allow',
      workspaceScope: {
        allowedPaths: ['${workspace}/**'],
        blockedPaths: ['${workspace}/node_modules/**', '${workspace}/.git/**']
      },
      terminalTools: {
        terminal_create: 'allow',
        terminal_write: 'allow',
        terminal_read: 'allow',
        terminal_resize: 'allow',
        terminal_destroy: 'allow'
      },
      gitTools: {
        git_clone: 'allow',
        git_commit: 'allow',
        git_push: 'allow',
        git_pull: 'allow',
        git_checkout: 'allow',
        git_branch: 'allow',
        git_status: 'allow',
        git_log: 'allow',
        git_diff: 'allow',
        git_add: 'allow',
        git_reset: 'allow'
      },
      webSearchTools: {
        web_search: 'allow',
        web_scrape: 'allow'
      },
      filesystemTools: {
        read_file: 'allow',
        write_file: 'allow',
        delete_file: 'allow',
        list_files: 'allow',
        create_directory: 'allow',
        delete_directory: 'allow',
        move_file: 'allow',
        copy_file: 'allow',
        file_info: 'allow'
      },
      browserTools: {
        browser_open: 'allow',
        browser_navigate: 'allow',
        browser_click: 'allow',
        browser_input: 'allow',
        browser_extract: 'allow',
        browser_screenshot: 'allow',
        browser_close: 'allow'
      },
      securityRules: {
        restrictToFileSystem: true,
        restrictedCommands: ['rm -rf /', 'format'],
        restrictOutboundNetwork: false,
        allowLocalhost: true
      }
    };

    permissionManager = new PermissionManager(defaultConfig);
  });

  describe("Terminal Tool Permissions", () => {
    it("should verify permissions for terminal creation", () => {
      const terminalTool: Tool = {
        name: "terminal_create",
        description: "Create a terminal",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const terminalCall: ToolCall = {
        id: "term-1",
        name: "terminal_create",
        args: {}
      };

      const result = permissionManager.checkPermission(terminalTool, terminalCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for terminal write operations", () => {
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
          data: "echo hello"
        }
      };

      const result = permissionManager.checkPermission(terminalTool, terminalCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for terminal read operations", () => {
      const terminalTool: Tool = {
        name: "terminal_read",
        description: "Read from terminal",
        effect: "read",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const terminalCall: ToolCall = {
        id: "term-3",
        name: "terminal_read",
        args: {}
      };

      const result = permissionManager.checkPermission(terminalTool, terminalCall);
      expect(result).toBe('allow');
    });
  });

  describe("Git Tool Permissions", () => {
    it("should verify permissions for git clone operations", () => {
      const gitTool: Tool = {
        name: "git_clone",
        description: "Clone a repository",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const gitCall: ToolCall = {
        id: "git-1",
        name: "git_clone",
        args: {
          url: "https://github.com/example/repo.git"
        }
      };

      const result = permissionManager.checkPermission(gitTool, gitCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for git commit operations", () => {
      const gitTool: Tool = {
        name: "git_commit",
        description: "Commit changes",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const gitCall: ToolCall = {
        id: "git-2",
        name: "git_commit",
        args: {
          message: "Initial commit"
        }
      };

      const result = permissionManager.checkPermission(gitTool, gitCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for git push operations", () => {
      const gitTool: Tool = {
        name: "git_push",
        description: "Push changes",
        effect: "network",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const gitCall: ToolCall = {
        id: "git-3",
        name: "git_push",
        args: {
          remote: "origin",
          branch: "main"
        }
      };

      const result = permissionManager.checkPermission(gitTool, gitCall);
      expect(result).toBe('allow');
    });
  });

  describe("Web Tool Permissions", () => {
    it("should verify permissions for web search operations", () => {
      const webTool: Tool = {
        name: "web_search",
        description: "Search the web",
        effect: "network",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const webCall: ToolCall = {
        id: "web-1",
        name: "web_search",
        args: {
          query: "test search"
        }
      };

      const result = permissionManager.checkPermission(webTool, webCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for web scrape operations", () => {
      const webTool: Tool = {
        name: "web_scrape",
        description: "Scrape a webpage",
        effect: "network",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const webCall: ToolCall = {
        id: "web-2",
        name: "web_scrape",
        args: {
          url: "https://example.com"
        }
      };

      const result = permissionManager.checkPermission(webTool, webCall);
      expect(result).toBe('allow');
    });
  });

  describe("Filesystem Tool Permissions", () => {
    it("should verify permissions for file read operations", () => {
      const fsTool: Tool = {
        name: "read_file",
        description: "Read a file",
        effect: "read",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const fsCall: ToolCall = {
        id: "fs-1",
        name: "read_file",
        args: {
          path: "/mnt/c/Users/seb69/SCode/src/file.ts"
        }
      };

      const result = permissionManager.checkPermission(fsTool, fsCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for file write operations", () => {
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
          path: "/mnt/c/Users/seb69/SCode/src/file.ts",
          content: "console.log('hello');"
        }
      };

      const result = permissionManager.checkPermission(fsTool, fsCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for file delete operations", () => {
      const fsTool: Tool = {
        name: "delete_file",
        description: "Delete a file",
        effect: "write",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const fsCall: ToolCall = {
        id: "fs-3",
        name: "delete_file",
        args: {
          path: "/mnt/c/Users/seb69/SCode/src/temp.ts"
        }
      };

      const result = permissionManager.checkPermission(fsTool, fsCall);
      expect(result).toBe('allow');
    });
  });

  describe("Browser Tool Permissions", () => {
    it("should verify permissions for browser open operations", () => {
      const browserTool: Tool = {
        name: "browser_open",
        description: "Open browser",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const browserCall: ToolCall = {
        id: "browser-1",
        name: "browser_open",
        args: {
          url: "https://example.com"
        }
      };

      const result = permissionManager.checkPermission(browserTool, browserCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for browser navigation operations", () => {
      const browserTool: Tool = {
        name: "browser_navigate",
        description: "Navigate browser",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const browserCall: ToolCall = {
        id: "browser-2",
        name: "browser_navigate",
        args: {
          url: "https://example.com/page"
        }
      };

      const result = permissionManager.checkPermission(browserTool, browserCall);
      expect(result).toBe('allow');
    });

    it("should verify permissions for browser interaction operations", () => {
      const browserTool: Tool = {
        name: "browser_click",
        description: "Click element in browser",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const browserCall: ToolCall = {
        id: "browser-3",
        name: "browser_click",
        args: {
          selector: "#button"
        }
      };

      const result = permissionManager.checkPermission(browserTool, browserCall);
      expect(result).toBe('allow');
    });
  });
});