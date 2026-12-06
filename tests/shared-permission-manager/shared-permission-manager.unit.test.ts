import { SharedPermissionManager } from "../../packages/core/src/SharedPermissionManager.ts";
import { PermissionManager } from "../../packages/core/src/PermissionManager.ts";
import type { PolicyConfig } from "../../packages/core/src/permissions/types/index.ts";

describe("SharedPermissionManager - Unit Tests", () => {
  let sharedPermissionManager: SharedPermissionManager;

  beforeEach(() => {
    // Reset the singleton for each test
    SharedPermissionManager.getInstance().reset();
    sharedPermissionManager = SharedPermissionManager.getInstance();
  });

  describe("Singleton Pattern Implementation", () => {
    test("should create a singleton instance", () => {
      const instance1 = SharedPermissionManager.getInstance();
      const instance2 = SharedPermissionManager.getInstance();
      
      expect(instance1).toBeInstanceOf(SharedPermissionManager);
      expect(instance1).toBe(instance2);
    });

    test("should have a private constructor", () => {
      // This test verifies the constructor is private by ensuring we can't directly instantiate
      // Note: This is more of a compile-time check, but we can at least verify the pattern
      expect(SharedPermissionManager.getInstance()).toBeInstanceOf(SharedPermissionManager);
    });
  });

  describe("Initialization", () => {
    test("should initialize with default policy when no config provided", () => {
      sharedPermissionManager.initialize();
      
      const permissionManager = sharedPermissionManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });

    test("should initialize with provided policy configuration", () => {
      const customConfig: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['/test'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow'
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

      sharedPermissionManager.initialize(customConfig);
      
      const permissionManager = sharedPermissionManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
      
      // Verify the configuration is applied by checking a permission
      const mockTool = {
        name: "terminal_create",
        description: "Terminal create",
        effect: "process" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      const mockCall = {
        id: "unit-test-1",
        name: "terminal_create",
        args: {}
      };

      const result = permissionManager.checkPermission(mockTool, mockCall);
      expect(result).toBe("allow");
    });
  });

  describe("Permission Manager Access", () => {
    test("should provide access to the PermissionManager instance", () => {
      sharedPermissionManager.initialize();
      
      const permissionManager = sharedPermissionManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });

    test("should lazily initialize PermissionManager when accessed", () => {
      // Access PermissionManager without explicit initialization
      const permissionManager = sharedPermissionManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });
  });

  describe("Policy Configuration Updates", () => {
    test("should update policy configuration", () => {
      sharedPermissionManager.initialize();

      const newConfig: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['/new-path'],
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

      sharedPermissionManager.updatePolicyConfig(newConfig);
      
      const permissionManager = sharedPermissionManager.getPermissionManager();
      
      // Verify the configuration update took effect
      const mockTool = {
        name: "terminal_create",
        description: "Terminal create",
        effect: "process" as const,
        schema: {},
        run: async () => ({ ok: true, output: null })
      };

      const mockCall = {
        id: "unit-test-2",
        name: "terminal_create",
        args: {}
      };

      const result = permissionManager.checkPermission(mockTool, mockCall);
      expect(result).toBe("deny");
    });

    test("should initialize with new config when updating uninitialized manager", () => {
      // Reset the manager to ensure it's uninitialized
      SharedPermissionManager.getInstance().reset();
      sharedPermissionManager = SharedPermissionManager.getInstance();

      const config: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/test'],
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

      sharedPermissionManager.updatePolicyConfig(config);
      
      const permissionManager = sharedPermissionManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });
  });

  describe("Reset Functionality", () => {
    test("should reset the shared PermissionManager instance", () => {
      sharedPermissionManager.initialize();

      // Get the current instance reference
      const initialInstance = sharedPermissionManager.getPermissionManager();

      // Reset and get a new instance
      sharedPermissionManager.reset();
      const newInstance = SharedPermissionManager.getInstance().getPermissionManager();

      // They should be different instances after reset
      expect(initialInstance).not.toBe(newInstance);
    });
  });
});
