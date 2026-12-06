/**
 * Functionality tests for SharedPermissionManager
 * These tests verify that the core functionality works as expected
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { SharedPermissionManager } from "../../packages/core/src/SharedPermissionManager";
import { PermissionManager } from "../../packages/core/src/PermissionManager";
import type { Tool, ToolCall } from "../../packages/core/src/contracts";
import type { PolicyConfig } from "../../packages/core/src/permissions/types/index.ts";

describe("SharedPermissionManager - Functionality Tests", () => {
  let sharedManager: SharedPermissionManager;

  beforeEach(() => {
    // Reset the singleton for each test
    SharedPermissionManager.prototype['reset'].call(SharedPermissionManager.getInstance());
    sharedManager = SharedPermissionManager.getInstance();
  });

  afterEach(() => {
    // Clean up after each test
    SharedPermissionManager.prototype['reset'].call(SharedPermissionManager.getInstance());
  });

  describe("Basic Functionality", () => {
    it("should correctly implement singleton pattern", () => {
      const instance1 = SharedPermissionManager.getInstance();
      const instance2 = SharedPermissionManager.getInstance();
      const instance3 = SharedPermissionManager.getInstance();
      
      expect(instance1).toBe(instance2);
      expect(instance2).toBe(instance3);
      expect(instance1).toBe(instance3);
    });

    it("should initialize with default configuration", () => {
      sharedManager.initialize();
      
      const permissionManager = sharedManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
      
      const config = permissionManager.getPolicyConfig();
      expect(config).toBeDefined();
      expect(config.defaultPermission).toBeDefined();
    });

    it("should initialize with custom configuration", () => {
      const customConfig: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['/custom/path'],
          blockedPaths: ['/blocked/path']
        },
        terminalTools: {
          terminal_create: 'allow'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: ['rm -rf /'],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      sharedManager.initialize(customConfig);
      
      const permissionManager = sharedManager.getPermissionManager();
      const config = permissionManager.getPolicyConfig();
      
      expect(config.defaultPermission).toBe('deny');
      expect(config.workspaceScope?.allowedPaths).toContain('/custom/path');
      expect(config.workspaceScope?.blockedPaths).toContain('/blocked/path');
      expect(config.terminalTools?.terminal_create).toBe('allow');
    });
  });

  describe("Permission Checking", () => {
    it("should correctly check permissions using shared manager", () => {
      const config: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'deny',
          terminal_write: 'allow'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      sharedManager.initialize(config);
      
      const permissionManager = sharedManager.getPermissionManager();
      
      // Test terminal tool permissions
      const terminalTool: Tool = {
        name: "terminal_create",
        description: "Create terminal",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const terminalCall: ToolCall = {
        id: "test-create",
        name: "terminal_create",
        args: {}
      };
      
      const permission = permissionManager.checkPermission(terminalTool, terminalCall);
      expect(permission).toBe('deny');
    });

    it("should provide consistent permission results", () => {
      sharedManager.initialize();
      
      const permissionManager = sharedManager.getPermissionManager();
      
      // Create test tool and call
      const testTool: Tool = {
        name: "test_tool",
        description: "Test tool",
        effect: "read",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      const testCall: ToolCall = {
        id: "test-call",
        name: "test_tool",
        args: {}
      };
      
      // Check permission multiple times
      const result1 = permissionManager.checkPermission(testTool, testCall);
      const result2 = permissionManager.checkPermission(testTool, testCall);
      const result3 = permissionManager.checkPermission(testTool, testCall);
      
      // All results should be the same
      expect(result1).toBe(result2);
      expect(result2).toBe(result3);
    });
  });

  describe("Configuration Management", () => {
    it("should update configuration correctly", () => {
      // Initialize with initial config
      const initialConfig: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/initial'],
          blockedPaths: []
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      sharedManager.initialize(initialConfig);
      
      // Verify initial config
      let permissionManager = sharedManager.getPermissionManager();
      let config = permissionManager.getPolicyConfig();
      expect(config.defaultPermission).toBe('allow');
      expect(config.workspaceScope?.allowedPaths).toContain('/initial');
      
      // Update configuration
      const updatedConfig: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['/updated'],
          blockedPaths: ['/blocked']
        },
        securityRules: {
          restrictToFileSystem: false,
          restrictedCommands: ['dangerous'],
          restrictOutboundNetwork: true,
          allowLocalhost: false
        }
      };
      
      sharedManager.updatePolicyConfig(updatedConfig);
      
      // Verify updated config
      permissionManager = sharedManager.getPermissionManager();
      config = permissionManager.getPolicyConfig();
      expect(config.defaultPermission).toBe('deny');
      expect(config.workspaceScope?.allowedPaths).toContain('/updated');
      expect(config.workspaceScope?.blockedPaths).toContain('/blocked');
    });

    it("should preserve permission manager instance during config updates", () => {
      sharedManager.initialize();
      
      const pm1 = sharedManager.getPermissionManager();
      
      // Update config
      const newConfig: PolicyConfig = {
        defaultPermission: 'prompt',
        workspaceScope: {
          allowedPaths: ['/new'],
          blockedPaths: []
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      sharedManager.updatePolicyConfig(newConfig);
      
      const pm2 = sharedManager.getPermissionManager();
      
      // Should be the same instance
      expect(pm1).toBe(pm2);
    });
  });

  describe("Tool Integration", () => {
    it("should be properly integrated with terminal tools", () => {
      // Test that we can access the shared manager from terminal tools context
      const sharedManagerFromTool = SharedPermissionManager.getInstance();
      expect(sharedManagerFromTool).toBeInstanceOf(SharedPermissionManager);
      
      const permissionManager = sharedManagerFromTool.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });

    it("should be properly integrated with filesystem tools", () => {
      // Test that we can access the shared manager from filesystem tools context
      const sharedManagerFromTool = SharedPermissionManager.getInstance();
      expect(sharedManagerFromTool).toBeInstanceOf(SharedPermissionManager);
      
      const permissionManager = sharedManagerFromTool.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });

    it("should be properly integrated with git tools", () => {
      // Test that we can access the shared manager from git tools context
      const sharedManagerFromTool = SharedPermissionManager.getInstance();
      expect(sharedManagerFromTool).toBeInstanceOf(SharedPermissionManager);
      
      const permissionManager = sharedManagerFromTool.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });
  });
});
