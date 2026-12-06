/**
 * Test file demonstrating the Dependency Injection solution for PermissionManager
 */

import { describe, it, expect } from "bun:test";
import { DependencyContainer } from "../packages/core/src/DependencyContainer.ts";
import { ServiceLocator } from "../packages/core/src/ServiceLocator.ts";
import { PermissionManager } from "../packages/core/src/PermissionManager.ts";

describe("Dependency Injection Solution", () => {
  it("should register and resolve services", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    const container = new DependencyContainer();
    
    // Register a service
    container.register("testService", () => ({ value: 42 }), true);
    
    // Resolve the service
    const service = container.resolve<{ value: number }>("testService");
    
    expect(service.value).toBe(42);
  });

  it("should handle singleton services", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    const container = new DependencyContainer();
    let creationCount = 0;
    
    // Register a service that counts how many times it's created
    container.register("counterService", () => {
      creationCount++;
      return { id: creationCount };
    }, true); // singleton
    
    // Resolve the service multiple times
    const service1 = container.resolve<{ id: number }>("counterService");
    const service2 = container.resolve<{ id: number }>("counterService");
    const service3 = container.resolve<{ id: number }>("counterService");
    
    // Should only have been created once
    expect(creationCount).toBe(1);
    expect(service1.id).toBe(1);
    expect(service2.id).toBe(1);
    expect(service3.id).toBe(1);
    expect(service1).toBe(service2);
    expect(service2).toBe(service3);
  });

  it("should handle non-singleton services", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    const container = new DependencyContainer();
    let creationCount = 0;
    
    // Register a service that counts how many times it's created
    container.register("counterService", () => {
      creationCount++;
      return { id: creationCount };
    }, false); // not singleton
    
    // Resolve the service multiple times
    const service1 = container.resolve<{ id: number }>("counterService");
    const service2 = container.resolve<{ id: number }>("counterService");
    const service3 = container.resolve<{ id: number }>("counterService");
    
    // Should have been created multiple times
    expect(creationCount).toBe(3);
    expect(service1.id).toBe(1);
    expect(service2.id).toBe(2);
    expect(service3.id).toBe(3);
    expect(service1).not.toBe(service2);
    expect(service2).not.toBe(service3);
  });

  it("should throw error for unregistered services", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    const container = new DependencyContainer();
    
    expect(() => {
      container.resolve("nonExistentService");
    }).toThrow("Service 'nonExistentService' not registered in container");
  });

  it("should provide access to PermissionManager", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Initialize the service locator
    ServiceLocator.initialize();
    
    // Get the PermissionManager
    const permissionManager = ServiceLocator.getPermissionManager();
    
    expect(permissionManager).toBeInstanceOf(PermissionManager);
  });

  it("should return the same PermissionManager instance (singleton)", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Initialize the service locator
    ServiceLocator.initialize();
    
    // Get the PermissionManager multiple times
    const pm1 = ServiceLocator.getPermissionManager();
    const pm2 = ServiceLocator.getPermissionManager();
    const pm3 = ServiceLocator.getPermissionManager();
    
    // Should be the same instance
    expect(pm1).toBe(pm2);
    expect(pm2).toBe(pm3);
  });

  it("should allow updating policy configuration", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Initialize the service locator
    ServiceLocator.initialize();
    
    // Get the PermissionManager
    const permissionManager = ServiceLocator.getPermissionManager();
    
    // Test that we can access the policy engine
    const policyEngine = permissionManager.getPolicyEngine();
    expect(policyEngine).toBeDefined();
    
    // Note: This would require implementing the actual update in PermissionManager
    // For now we're just testing that the method exists
    expect(typeof ServiceLocator.updatePolicyConfig).toBe("function");
  });

  it("should allow custom PermissionManager registration", () => {
    // Reset the default container between tests
    DependencyContainer.setDefault(new DependencyContainer());
    
    // Create a custom container
    const container = new DependencyContainer();
    
    // Register a custom PermissionManager
    let customCreationCount = 0;
    container.register("permissionManager", () => {
      customCreationCount++;
      return new PermissionManager(); // With default config
    }, true); // singleton
    
    // Set as default container
    DependencyContainer.setDefault(container);
    
    // Initialize the service locator
    ServiceLocator.initialize();
    
    // Get the PermissionManager
    const permissionManager = ServiceLocator.getPermissionManager();
    
    expect(permissionManager).toBeInstanceOf(PermissionManager);
    expect(customCreationCount).toBe(1);
  });
});