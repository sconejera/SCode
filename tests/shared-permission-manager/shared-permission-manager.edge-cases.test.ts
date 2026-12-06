import { SharedPermissionManager } from "../../packages/core/src/SharedPermissionManager";
import { PermissionManager } from "../../packages/core/src/PermissionManager";
import type { PolicyConfig } from "../../packages/core/src/permissions/types/index.ts";

describe("SharedPermissionManager - Edge Cases and Boundary Conditions", () => {
  let sharedPermissionManager: SharedPermissionManager;

  beforeEach(() => {
    // Reset the singleton for each test
    SharedPermissionManager.getInstance().reset();
    sharedPermissionManager = SharedPermissionManager.getInstance();
  });

  describe("Extreme Configuration Values", () => {
    test("should handle configuration with extreme values", () => {
      // Configuration with many restrictive rules
      const extremeConfig: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: Array(1000).fill('/workspace/path'),
          blockedPaths: Array(1000).fill('/blocked/path')
        },
        terminalTools: {
          terminal_create: 'deny',
          terminal_write: 'deny',
          terminal_read: 'deny',
          terminal_resize: 'deny',
          terminal_destroy: 'deny'
        },
        gitTools: Object.fromEntries(
          Array(100).fill(0).map((_, i) => [`git_custom_${i}`, 'deny'])
        ) as any,
        webSearchTools: {
          web_search: 'deny',
          web_scrape: 'deny'
        },
        filesystemTools: {
          read_file: 'deny',
          write_file: 'deny',
          delete_file: 'deny',
          list_files: 'deny',
          create_directory: 'deny',
          delete_directory: 'deny',
          move_file: 'deny',
          copy_file: 'deny',
          file_info: 'deny'
        },
        browserTools: {
          browser_open: 'deny',
          browser_navigate: 'deny',
          browser_click: 'deny',
          browser_input: 'deny',
          browser_extract: 'deny',
          browser_screenshot: 'deny',
          browser_close: 'deny'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: Array(1000).fill('restricted_cmd'),
          restrictOutboundNetwork: true,
          allowLocalhost: false
        }
      };

      // Should not crash with extreme config
      expect(() => {
        sharedPermissionManager.initialize(extremeConfig);
        const pm = sharedPermissionManager.getPermissionManager();
        expect(pm).toBeInstanceOf(PermissionManager);
      }).not.toThrow();
    });

    test("should handle minimal configuration", () => {
      // Minimal valid configuration
      const minimalConfig = {
        defaultPermission: 'prompt' as const,
        workspaceScope: {
          allowedPaths: [],
          blockedPaths: []
        },
        securityRules: {
          restrictToFileSystem: false,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      // Should not crash with minimal configuration
      expect(() => {
        sharedPermissionManager.initialize(minimalConfig);
        const pm = sharedPermissionManager.getPermissionManager();
        expect(pm).toBeInstanceOf(PermissionManager);
      }).not.toThrow();
    });
  });

  describe("Concurrency and Race Conditions", () => {
    test("should handle concurrent accesses without race conditions", async () => {
      sharedPermissionManager.initialize();

      // Run many concurrent accesses
      const promises = [];
      for (let i = 0; i < 200; i++) {
        const promise = new Promise<PermissionManager>((resolve) => {
          setTimeout(() => {
            const pm = sharedPermissionManager.getPermissionManager();
            resolve(pm);
          }, 0);
        });
        promises.push(promise);
      }

      // All should return the same instance
      const results = await Promise.all(promises);
      const firstInstance = results[0];
      expect(results.every(pm => pm === firstInstance)).toBe(true);
    });

    test("should handle concurrent configuration updates", async () => {
      const config1: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/test1'],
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

      const config2: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['/test2'],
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

      // Initialize with first config
      sharedPermissionManager.initialize(config1);
      const permissionManager = sharedPermissionManager.getPermissionManager();

      // Set up test tool
      const mockTool = {
        name: "terminal_create",
        description: "Create terminal",
        effect: "process" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      const mockCall = {
        id: "edge-test-1",
        name: "terminal_create",
        args: {}
      };

      // Concurrently update configuration and check permissions
      const updatePromises = [];
      const checkPromises = [];

      for (let i = 0; i < 50; i++) {
        // Schedule configuration updates
        const updatePromise = new Promise<void>((resolve) => {
          setTimeout(() => {
            sharedPermissionManager.updatePolicyConfig(i % 2 === 0 ? config1 : config2);
            resolve();
          }, 0);
        });
        updatePromises.push(updatePromise);

        // Schedule permission checks
        const checkPromise = new Promise<"allow" | "ask" | "deny">((resolve) => {
          setTimeout(() => {
            const result = permissionManager.checkPermission(mockTool, { ...mockCall, id: `check-${i}` });
            resolve(result);
          }, 0);
        });
        checkPromises.push(checkPromise);
      }

      // Wait for all operations to complete
      await Promise.all([...updatePromises, ...checkPromises]);

      // Verify the permission manager is still functional
      const finalResult = permissionManager.checkPermission(mockTool, { ...mockCall, id: "final" });
      expect(["allow", "ask", "deny"]).toContain(finalResult);
    });
  });

  describe("Error Conditions", () => {
    test("should handle repeated reset operations gracefully", () => {
      // Perform multiple resets
      for (let i = 0; i < 10; i++) {
        sharedPermissionManager.reset();
        SharedPermissionManager.getInstance().reset();
        
        // Should still be able to get a new instance
        const newInstance = SharedPermissionManager.getInstance();
        expect(newInstance).toBeInstanceOf(SharedPermissionManager);
      }
    });

    test("should handle rapid initialization and access cycles", () => {
      for (let i = 0; i < 100; i++) {
        // Reset, initialize, and access in quick succession
        sharedPermissionManager.reset();
        sharedPermissionManager = SharedPermissionManager.getInstance();
        sharedPermissionManager.initialize();
        
        const pm = sharedPermissionManager.getPermissionManager();
        expect(pm).toBeInstanceOf(PermissionManager);
      }
    });
  });

  describe("Resource Exhaustion Resilience", () => {
    test("should handle permission log overflow gracefully", () => {
      sharedPermissionManager.initialize();
      const permissionManager = sharedPermissionManager.getPermissionManager();
      
      const mockTool = {
        name: "overflow_test",
        description: "Overflow test tool",
        effect: "read" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      // Add many entries to the log
      for (let i = 0; i < 10000; i++) {
        const mockCall = {
          id: `overflow-${i}`,
          name: "overflow_test",
          args: { index: i }
        };

        permissionManager.checkPermission(mockTool, mockCall);
      }

      // Should not crash and should maintain log accessibility
      const log = permissionManager.getPermissionLog();
      expect(Array.isArray(log)).toBe(true);
      
      // Test that limiting works
      const limitedLog = permissionManager.getPermissionLog(10);
      expect(limitedLog.length).toBe(10);
    });

    test("should maintain performance with very large configurations", () => {
      // Create a very large configuration
      const largeConfig: PolicyConfig = {
        defaultPermission: 'prompt',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: Object.fromEntries(
          Array(1000).fill(0).map((_, i) => [`terminal_custom_${i}`, i % 2 === 0 ? 'allow' : 'deny'])
        ) as any,
        gitTools: Object.fromEntries(
          Array(1000).fill(0).map((_, i) => [`git_custom_${i}`, i % 3 === 0 ? 'allow' : 'prompt'])
        ) as any,
        webSearchTools: {
          web_search: 'allow',
          web_scrape: 'prompt'
        },
        filesystemTools: Object.fromEntries(
          Array(1000).fill(0).map((_, i) => [`custom_op_${i}`, i % 4 === 0 ? 'allow' : 'deny'])
        ) as any,
        browserTools: {
          browser_open: 'prompt',
          browser_navigate: 'prompt',
          browser_click: 'prompt',
          browser_input: 'prompt',
          browser_extract: 'prompt',
          browser_screenshot: 'prompt',
          browser_close: 'prompt'
        },
        securityRules: {
          restrictToFileSystem: false,
          restrictedCommands: Array(2000).fill('cmd').map((cmd, i) => `${cmd}_${i}`),
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      const startTime = performance.now();
      sharedPermissionManager.initialize(largeConfig);
      const endTime = performance.now();

      // Creation should be reasonably fast (less than 200ms)
      expect(endTime - startTime).toBeLessThan(200);

      // Permission checks should also be fast
      const checkStartTime = performance.now();
      const mockTool = {
        name: "terminal_custom_123",
        description: "Large config test",
        effect: "process" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      const mockCall = {
        id: "large-config-test",
        name: "terminal_custom_123",
        args: {}
      };

      const result = sharedPermissionManager.getPermissionManager().checkPermission(mockTool, mockCall);
      const checkEndTime = performance.now();

      expect(checkEndTime - checkStartTime).toBeLessThan(20); // Less than 20ms
      expect(result).toBeDefined();
    });
  });
});
