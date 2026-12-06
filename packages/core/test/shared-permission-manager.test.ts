/**
 * Pruebas para el SharedPermissionManager
 */

import { SharedPermissionManager } from "../src/SharedPermissionManager.ts";
import { PermissionManager } from "../src/PermissionManager.ts";
import { DEFAULT_POLICY } from "./stub-default-policy.ts";
import { describe, it, expect, beforeEach } from "bun:test";

describe("SharedPermissionManager", () => {
  beforeEach(() => {
    // Resetear el singleton antes de cada prueba
    const instance = SharedPermissionManager.getInstance();
    (instance as any).reset();
  });

  it("should create a singleton instance", () => {
    const instance1 = SharedPermissionManager.getInstance();
    const instance2 = SharedPermissionManager.getInstance();
    
    expect(instance1).toBe(instance2);
  });

  it("should initialize with default policy", () => {
    const sharedManager = SharedPermissionManager.getInstance();
    sharedManager.initialize();
    
    const permissionManager = sharedManager.getPermissionManager();
    expect(permissionManager).toBeInstanceOf(PermissionManager);
  });

  it("should initialize with custom policy", () => {
    const customPolicy = {
      ...DEFAULT_POLICY,
      workspaceScope: {
        ...DEFAULT_POLICY.workspaceScope,
        allowNetworkAccess: false
      }
    };
    
    const sharedManager = SharedPermissionManager.getInstance();
    sharedManager.initialize(customPolicy);
    
    const permissionManager = sharedManager.getPermissionManager();
    expect(permissionManager).toBeInstanceOf(PermissionManager);
  });

  it("should update policy configuration", () => {
    const sharedManager = SharedPermissionManager.getInstance();
    sharedManager.initialize();
    
    const customPolicy = {
      ...DEFAULT_POLICY,
      workspaceScope: {
        ...DEFAULT_POLICY.workspaceScope,
        allowNetworkAccess: false
      }
    };
    
    sharedManager.updatePolicyConfig(customPolicy);
    // Verificar que no lance excepciones
    expect(true).toBe(true);
  });

  it("should get the same PermissionManager instance", () => {
    const sharedManager = SharedPermissionManager.getInstance();
    sharedManager.initialize();
    
    const pm1 = sharedManager.getPermissionManager();
    const pm2 = sharedManager.getPermissionManager();
    
    expect(pm1).toBe(pm2);
  });
});