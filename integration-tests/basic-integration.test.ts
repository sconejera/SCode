import { describe, test, expect } from "bun:test";
import { PermissionManager } from "../packages/core/src/PermissionManager";
import { ToolRegistry } from "../packages/core/src/tools/registry";

describe("Basic Integration Test", () => {
  test("should create PermissionManager and ToolRegistry instances", () => {
    // Test PermissionManager creation
    const permissionManager = new PermissionManager();
    expect(permissionManager).toBeInstanceOf(PermissionManager);
    
    // Test ToolRegistry creation
    const toolRegistry = new ToolRegistry();
    expect(toolRegistry).toBeInstanceOf(ToolRegistry);
    
    console.log("Basic integration test passed");
  });
});
