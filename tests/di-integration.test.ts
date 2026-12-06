/**
 * Integration test for the Dependency Injection solution
 */

import { describe, it, expect } from "bun:test";
import { DependencyContainer } from "../packages/core/src/DependencyContainer.ts";
import { ServiceLocator } from "../packages/core/src/ServiceLocator.ts";
import { PermissionManager } from "../packages/core/src/PermissionManager.ts";
import { Tool, ToolCall } from "../packages/core/src/contracts.ts";

describe("Dependency Injection Integration", () => {
  it("should allow tools to access shared PermissionManager through ServiceLocator", () => {
    // Reset to a clean state for each test
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Initialize the ServiceLocator
    ServiceLocator.initialize();
    
    // Get the PermissionManager through ServiceLocator
    const pm1 = ServiceLocator.getPermissionManager();
    
    // Simulate another tool accessing the same instance
    const pm2 = ServiceLocator.getPermissionManager();
    
    // They should be the same instance (singleton)
    expect(pm1).toBe(pm2);
    expect(pm1).toBeInstanceOf(PermissionManager);
  });

  it("should work with actual permission checks", () => {
    // Reset to a clean state for each test
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Initialize the ServiceLocator
    ServiceLocator.initialize();
    
    // Get the PermissionManager
    const permissionManager = ServiceLocator.getPermissionManager();
    
    // Create a test tool and call
    const testTool: Tool = {
      name: "test_tool",
      description: "A test tool",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: "test" })
    };
    
    const testCall: ToolCall = {
      id: "test-call-1",
      name: "test_tool",
      args: {}
    };
    
    // Perform a permission check
    const permission = permissionManager.checkPermission(testTool, testCall);
    
    // Should return a valid permission decision
    expect(["allow", "deny", "prompt"]).toContain(permission);
  });

  it("should maintain backward compatibility with SharedPermissionManager", () => {
    // Reset to a clean state for each test
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Initialize the ServiceLocator
    ServiceLocator.initialize();
    
    // Get PermissionManager through ServiceLocator
    const pmFromDI = ServiceLocator.getPermissionManager();
    
    // Get PermissionManager through SharedPermissionManager
    const { SharedPermissionManager } = require("../packages/core/src/SharedPermissionManager.ts");
    const sharedPM = SharedPermissionManager.getInstance();
    const pmFromShared = sharedPM.getPermissionManager();
    
    // They should be the same instance
    expect(pmFromDI).toBe(pmFromShared);
  });

  it("should allow custom PermissionManager registration", () => {
    // Reset to a clean state for each test
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Create a custom container
    const customContainer = new DependencyContainer();
    
    // Track creation
    let creationCount = 0;
    
    // Register a custom PermissionManager factory
    customContainer.register("permissionManager", () => {
      creationCount++;
      return new PermissionManager(); // With default config
    }, true); // singleton
    
    // Set custom container as default
    DependencyContainer.setDefault(customContainer);
    
    // Initialize ServiceLocator (it should use our custom container)
    ServiceLocator.initialize();
    
    // Get PermissionManager
    const pm1 = ServiceLocator.getPermissionManager();
    const pm2 = ServiceLocator.getPermissionManager();
    
    // Should be the same instance
    expect(pm1).toBe(pm2);
    
    // Should have been created only once
    expect(creationCount).toBe(1);
  });
});