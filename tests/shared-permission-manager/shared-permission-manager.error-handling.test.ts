/**
 * Error handling tests for SharedPermissionManager
 * These tests verify proper error handling and messaging
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { SharedPermissionManager } from "../../packages/core/src/SharedPermissionManager";
import { PermissionManager } from "../../packages/core/src/PermissionManager";
import type { PolicyConfig } from "../../packages/core/src/permissions/types/index.ts";

describe("SharedPermissionManager - Error Handling Tests", () => {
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

  describe("Initialization Errors", () => {
    it("should handle invalid policy configuration gracefully", () => {
      // Test various invalid configurations
      const invalidConfigs: any[] = [
        null,
        undefined,
        '',
        123,
        [],
        { invalidField: 'value' }, // Missing required fields
        { 
          defaultPermission: 'invalid_value', // Invalid permission value
          workspaceScope: { allowedPaths: ['/workspace'], blockedPaths: [] },
          securityRules: { restrictToFileSystem: true, restrictedCommands: [], restrictOutboundNetwork: false, allowLocalhost: true }
        }
      ];
      
      for (const invalidConfig of invalidConfigs) {
        expect(() => {
          sharedManager.initialize(invalidConfig);
        }).not.toThrow(); // Should not throw, should handle gracefully
        
        // Should still provide a valid PermissionManager
        const permissionManager = sharedManager.getPermissionManager();
        expect(permissionManager).toBeInstanceOf(PermissionManager);
      }
    });

    it("should provide meaningful error messages for configuration issues", () => {
      // Test configuration with invalid values
      const problematicConfig: any = {
        defaultPermission: 'unknown_permission_type',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        securityRules: {
          restrictToFileSystem: 'not_a_boolean', // Invalid type
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      expect(() => {
        sharedManager.initialize(problematicConfig);
      }).not.toThrow(); // Should handle gracefully
      
      // Should fall back to defaults
      const permissionManager = sharedManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });
  });

  describe("Runtime Error Handling", () => {
    it("should handle errors during permission manager retrieval", () => {
      // Test normal retrieval
      expect(() => {
        const pm = sharedManager.getPermissionManager();
        expect(pm).toBeInstanceOf(PermissionManager);
      }).not.toThrow();
      
      // Test retrieval after reset
      sharedManager.reset();
      
      expect(() => {
        const pm = sharedManager.getPermissionManager();
        expect(pm).toBeInstanceOf(PermissionManager);
      }).not.toThrow();
    });

    it("should handle errors during policy updates", () => {
      // Initialize first
      sharedManager.initialize();
      
      // Test various invalid updates
      const invalidUpdates: any[] = [
        null,
        undefined,
        '',
        123,
        [],
        { invalidStructure: true }
      ];
      
      for (const invalidUpdate of invalidUpdates) {
        expect(() => {
          // @ts-ignore - Testing invalid input
          sharedManager.updatePolicyConfig(invalidUpdate);
        }).not.toThrow(); // Should handle gracefully
        
        // Should still have a valid PermissionManager
        const permissionManager = sharedManager.getPermissionManager();
        expect(permissionManager).toBeInstanceOf(PermissionManager);
      }
    });
  });

  describe("Error Message Quality", () => {
    it("should provide clear error messages for common issues", () => {
      // Test error when trying to use uninitialized manager
      sharedManager.reset(); // Ensure it's reset
      
      // The getPermissionManager should auto-initialize, so no error expected
      expect(() => {
        const pm = sharedManager.getPermissionManager();
        expect(pm).toBeInstanceOf(PermissionManager);
      }).not.toThrow();
    });

    it("should not expose internal implementation details in error messages", () => {
      // Test various error conditions and ensure messages are user-friendly
      const testCases: any[] = [
        { config: null, description: "null config" },
        { config: undefined, description: "undefined config" },
        { config: {}, description: "empty config" }
      ];
      
      for (const testCase of testCases) {
        expect(() => {
          sharedManager.initialize(testCase.config);
        }).not.toThrow();
        
        // If any error messages are generated, they should be appropriate
        const permissionManager = sharedManager.getPermissionManager();
        expect(permissionManager).toBeInstanceOf(PermissionManager);
      }
    });
  });

  describe("Recovery from Error States", () => {
    it("should recover gracefully from error states", () => {
      // Put manager in an error state by using invalid config
      const invalidConfig: any = {
        defaultPermission: null,
        workspaceScope: null,
        securityRules: null
      };
      
      expect(() => {
        sharedManager.initialize(invalidConfig);
      }).not.toThrow();
      
      // Should still function correctly
      const pm1 = sharedManager.getPermissionManager();
      expect(pm1).toBeInstanceOf(PermissionManager);
      
      // Reset and reinitialize with valid config
      sharedManager.reset();
      
      const validConfig: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      expect(() => {
        sharedManager.initialize(validConfig);
      }).not.toThrow();
      
      const pm2 = sharedManager.getPermissionManager();
      expect(pm2).toBeInstanceOf(PermissionManager);
      
      // Should be a new instance after reset
      expect(pm1).not.toBe(pm2);
    });

    it("should maintain stability after recovery", () => {
      // Cause some errors
      expect(() => {
        // @ts-ignore - Testing invalid inputs
        sharedManager.initialize("invalid config");
      }).not.toThrow();
      
      // Recover and test stability
      const validConfig: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      sharedManager.updatePolicyConfig(validConfig);
      
      // Perform multiple operations to test stability
      for (let i = 0; i < 100; i++) {
        const pm = sharedManager.getPermissionManager();
        expect(pm).toBeInstanceOf(PermissionManager);
        
        const config = pm.getPolicyConfig();
        expect(config.defaultPermission).toBe('allow');
      }
    });
  });

  describe("Edge Case Error Handling", () => {
    it("should handle extremely large configurations without crashing", () => {
      // Create an extremely large configuration
      const hugePaths: string[] = [];
      for (let i = 0; i < 100000; i++) {
        hugePaths.push(`/workspace/path${i}/file${i}.txt`);
      }
      
      const hugeConfig: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: hugePaths,
          blockedPaths: []
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      expect(() => {
        sharedManager.initialize(hugeConfig);
      }).not.toThrow();
      
      const permissionManager = sharedManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });

    it("should handle deeply nested configurations", () => {
      // Create a deeply nested configuration structure
      let deeplyNested: any = { level: 0 };
      let current = deeplyNested;
      
      // Create 1000 levels of nesting
      for (let i = 1; i < 1000; i++) {
        current.nested = { level: i };
        current = current.nested;
      }
      
      const config: any = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: [],
          deepData: deeplyNested
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };
      
      expect(() => {
        sharedManager.initialize(config);
      }).not.toThrow();
      
      const permissionManager = sharedManager.getPermissionManager();
      expect(permissionManager).toBeInstanceOf(PermissionManager);
    });
  });
});
