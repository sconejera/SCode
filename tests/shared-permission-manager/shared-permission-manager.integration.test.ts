import { SharedPermissionManager } from "../../packages/core/src/SharedPermissionManager";
import { PermissionManager } from "../../packages/core/src/PermissionManager";
import type { PolicyConfig } from "../../packages/core/src/permissions/types/index.ts";
import type { Tool, ToolCall } from "../../packages/core/src/contracts";
// Import actual tools to test integration
import { terminalTools } from "../../packages/tools/src/terminal-tool";

describe("SharedPermissionManager - Integration Tests", () => {
  let sharedPermissionManager: SharedPermissionManager;

  beforeEach(() => {
    // Reset the singleton for each test
    SharedPermissionManager.getInstance().reset();
    sharedPermissionManager = SharedPermissionManager.getInstance();
  });

  describe("Cross-Tool Instance Sharing", () => {
    test("should ensure all tools use the same PermissionManager instance", () => {
      // Initialize shared permission manager
      const config: PolicyConfig = {
        defaultPermission: 'prompt',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow',
          terminal_write: 'allow',
          terminal_read: 'allow',
          terminal_resize: 'allow',
          terminal_destroy: 'allow'
        },
        gitTools: {
          git_clone: 'prompt'
        },
        webSearchTools: {
          web_search: 'allow'
        },
        filesystemTools: {
          read_file: 'allow'
        },
        browserTools: {
          browser_open: 'prompt'
        },
        securityRules: {
          restrictToFileSystem: false,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      sharedPermissionManager.initialize(config);

      // Get terminal tools
      const tools = terminalTools();
      
      // All tools should be able to access the same shared permission manager
      expect(tools.length).toBeGreaterThan(0);
      
      // We can't directly test the internal instance sharing without modifying the tool implementations,
      // but we can verify they all use the same configuration by testing consistent behavior
      
      // Configure a rule that affects all tools
      sharedPermissionManager.updatePolicyConfig({
        ...config,
        defaultPermission: 'deny',
        filesystemTools: {
          ...config.filesystemTools,
          read_file: 'deny'  // Also update the filesystem permission to ensure consistency
        }
      });

      // All tools should now be affected by the change
      const permissionManager = sharedPermissionManager.getPermissionManager();
      
      // Test with an unknown tool to verify default permission is applied
      const mockTool = {
        name: "unknown_tool",
        description: "Test tool",
        effect: "read" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      const mockCall = {
        id: "integration-test-1",
        name: "unknown_tool",
        args: {}
      };

      const result = permissionManager.checkPermission(mockTool, mockCall);
      expect(result).toBe("deny"); // Should reflect the updated default permission
    });

    test("should maintain consistent configuration across tool accesses", () => {
      const permissiveConfig: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow'
        },
        gitTools: {
          git_clone: 'allow'
        },
        webSearchTools: {
          web_search: 'allow'
        },
        filesystemTools: {
          read_file: 'allow'
        },
        browserTools: {
          browser_open: 'allow'
        },
        securityRules: {
          restrictToFileSystem: false,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      sharedPermissionManager.initialize(permissiveConfig);
      
      const permissionManager1 = sharedPermissionManager.getPermissionManager();
      
      // Access again to ensure we get the same instance
      const permissionManager2 = sharedPermissionManager.getPermissionManager();
      
      expect(permissionManager1).toBe(permissionManager2);
      
      // Verify configuration is consistent
      const mockTool = {
        name: "terminal_create",
        description: "Terminal create",
        effect: "process" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      const mockCall = {
        id: "integration-test-2",
        name: "terminal_create",
        args: {}
      };

      const result1 = permissionManager1.checkPermission(mockTool, mockCall);
      const result2 = permissionManager2.checkPermission(mockTool, mockCall);
      
      expect(result1).toBe(result2);
      expect(result1).toBe("allow");
    });
  });

  describe("Configuration Propagation", () => {
    test("should propagate configuration changes to all tool accesses", () => {
      // Start with permissive configuration
      const initialConfig: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow'
        },
        gitTools: {
          git_clone: 'allow'
        },
        webSearchTools: {
          web_search: 'allow'
        },
        filesystemTools: {
          read_file: 'allow'
        },
        browserTools: {
          browser_open: 'allow'
        },
        securityRules: {
          restrictToFileSystem: false,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      sharedPermissionManager.initialize(initialConfig);
      
      // Verify initial state
      const permissionManager = sharedPermissionManager.getPermissionManager();
      
      const mockTool = {
        name: "terminal_create",
        description: "Terminal create",
        effect: "process" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      const mockCall = {
        id: "integration-test-3",
        name: "terminal_create",
        args: {}
      };

      const initialResult = permissionManager.checkPermission(mockTool, mockCall);
      expect(initialResult).toBe("allow");

      // Update to restrictive configuration
      const restrictiveConfig: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'deny'
        },
        gitTools: {
          git_clone: 'deny'
        },
        webSearchTools: {
          web_search: 'deny'
        },
        filesystemTools: {
          read_file: 'deny'
        },
        browserTools: {
          browser_open: 'deny'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: true,
          allowLocalhost: false
        }
      };

      sharedPermissionManager.updatePolicyConfig(restrictiveConfig);

      // Verify the change propagated
      const updatedResult = permissionManager.checkPermission(mockTool, mockCall);
      expect(updatedResult).toBe("deny");
    });
  });
});
