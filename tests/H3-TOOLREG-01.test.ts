import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { ToolRegistry, toolRegistry } from "../packages/core/src/tools/registry";
import type { Tool } from "../packages/core/src/contracts";

// Mock tools for testing
const mockTool1: Tool = {
  name: "mock_tool_1",
  description: "A mock tool for testing",
  effect: "read",
  schema: { type: "object", properties: {} },
  run: async () => ({ ok: true, output: "success" })
};

const mockTool2: Tool = {
  name: "mock_tool_2",
  description: "Another mock tool for testing",
  effect: "process",
  schema: { type: "object", properties: {} },
  run: async () => ({ ok: true, output: "success" })
};

describe("H3-TOOLREG-01: Tool Registry Core Functionality", () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry();
  });

  afterEach(() => {
    // Clear all tools between tests
    const toolNames = registry.getToolNames();
    toolNames.forEach(name => registry.unregisterTool(name));
  });

  test("should initialize with empty registry", () => {
    expect(registry.getToolNames()).toHaveLength(0);
    expect(registry.getAllTools()).toHaveLength(0);
  });

  test("should register a tool successfully", () => {
    registry.registerTool(mockTool1);
    
    expect(registry.hasTool("mock_tool_1")).toBe(true);
    expect(registry.getTool("mock_tool_1")).toEqual(mockTool1);
    expect(registry.getToolNames()).toContain("mock_tool_1");
  });

  test("should register tool with category", () => {
    registry.registerTool(mockTool1, "test_category");
    
    const toolsInCategory = registry.getToolsByCategory("test_category");
    expect(toolsInCategory).toHaveLength(1);
    expect(toolsInCategory[0]).toEqual(mockTool1);
  });

  test("should replace existing tool when registering with same name", () => {
    const originalTool: Tool = {
      ...mockTool1,
      description: "Original tool"
    };
    
    const updatedTool: Tool = {
      ...mockTool1,
      description: "Updated tool"
    };
    
    registry.registerTool(originalTool);
    registry.registerTool(updatedTool);
    
    const retrievedTool = registry.getTool("mock_tool_1");
    expect(retrievedTool?.description).toBe("Updated tool");
  });

  test("should get all registered tools", () => {
    registry.registerTool(mockTool1);
    registry.registerTool(mockTool2);
    
    const allTools = registry.getAllTools();
    expect(allTools).toHaveLength(2);
    expect(allTools.map(t => t.name)).toContain("mock_tool_1");
    expect(allTools.map(t => t.name)).toContain("mock_tool_2");
  });

  test("should unregister tool successfully", () => {
    registry.registerTool(mockTool1);
    expect(registry.hasTool("mock_tool_1")).toBe(true);
    
    const result = registry.unregisterTool("mock_tool_1");
    expect(result).toBe(true);
    expect(registry.hasTool("mock_tool_1")).toBe(false);
  });

  test("should return false when unregistering non-existent tool", () => {
    const result = registry.unregisterTool("non_existent_tool");
    expect(result).toBe(false);
  });

  test("should remove tool from categories when unregistered", () => {
    registry.registerTool(mockTool1, "test_category");
    expect(registry.getToolsByCategory("test_category")).toHaveLength(1);
    
    registry.unregisterTool("mock_tool_1");
    expect(registry.getToolsByCategory("test_category")).toHaveLength(0);
  });

  test("should handle multiple tools in same category", () => {
    registry.registerTool(mockTool1, "shared_category");
    registry.registerTool(mockTool2, "shared_category");
    
    const tools = registry.getToolsByCategory("shared_category");
    expect(tools).toHaveLength(2);
    expect(tools.map(t => t.name)).toContain("mock_tool_1");
    expect(tools.map(t => t.name)).toContain("mock_tool_2");
  });

  test("should return empty array for non-existent category", () => {
    const tools = registry.getToolsByCategory("non_existent_category");
    expect(tools).toHaveLength(0);
    expect(tools).toEqual([]);
  });

  test("should maintain global registry instance", () => {
    expect(toolRegistry).toBeInstanceOf(ToolRegistry);
    toolRegistry.registerTool(mockTool1);
    expect(toolRegistry.hasTool("mock_tool_1")).toBe(true);
    toolRegistry.unregisterTool("mock_tool_1");
  });
});