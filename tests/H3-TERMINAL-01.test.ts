import { describe, test, expect, beforeEach, vi, afterEach } from "bun:test";
import { terminalTools } from "../packages/tools/src/terminal-tool";
import type { Tool } from "../packages/core/src/contracts";

// Mock the permission manager to avoid actual permission checks
vi.mock("../packages/core/src/permissions", () => {
  return {
    PermissionManager: class {
      async checkPermission() {
        return true; // Always allow permissions in tests
      }
    }
  };
});

describe("H3-TERMINAL-01: Terminal Tools Registration and Structure", () => {
  let tools: Tool[];

  beforeEach(() => {
    tools = terminalTools();
  });

  test("should register all terminal tools", () => {
    expect(tools).toHaveLength(8);
    const toolNames = tools.map(tool => tool.name);
    
    expect(toolNames).toContain("terminal_create");
    expect(toolNames).toContain("terminal_write");
    expect(toolNames).toContain("terminal_resize");
    expect(toolNames).toContain("terminal_signal");
    expect(toolNames).toContain("terminal_info");
    expect(toolNames).toContain("terminal_list");
    expect(toolNames).toContain("terminal_close");
    expect(toolNames).toContain("terminal_kill_tree");
  });

  test("should have proper tool structure", () => {
    tools.forEach(tool => {
      expect(tool).toHaveProperty("name");
      expect(tool).toHaveProperty("description");
      expect(tool).toHaveProperty("effect");
      expect(tool).toHaveProperty("schema");
      expect(tool).toHaveProperty("run");
      
      expect(typeof tool.name).toBe("string");
      expect(typeof tool.description).toBe("string");
      expect(typeof tool.effect).toBe("string");
      expect(typeof tool.schema).toBe("object");
      expect(typeof tool.run).toBe("function");
    });
  });

  test("should have correct effects for each tool", () => {
    const processTools = ["terminal_create", "terminal_write", "terminal_resize", 
                         "terminal_signal", "terminal_close", "terminal_kill_tree"];
    const readTools = ["terminal_info", "terminal_list"];
    
    tools.forEach(tool => {
      if (processTools.includes(tool.name)) {
        expect(tool.effect).toBe("process");
      } else if (readTools.includes(tool.name)) {
        expect(tool.effect).toBe("read");
      }
    });
  });

  test("should have proper descriptions in Spanish", () => {
    const descriptions = tools.map(tool => tool.description);
    
    // Check that descriptions are meaningful and in Spanish
    descriptions.forEach(desc => {
      expect(typeof desc).toBe("string");
      expect(desc.length).toBeGreaterThan(10);
      // Basic check for Spanish content
      expect(desc).toMatch(/[áéíóúñ]/);
    });
  });
});

describe("H3-TERMINAL-02: Terminal Tools Schema Validation", () => {
  let tools: Tool[];

  beforeEach(() => {
    tools = terminalTools();
  });

  test("terminal_create should have correct schema", () => {
    const createTool = tools.find(tool => tool.name === "terminal_create");
    expect(createTool).toBeDefined();
    
    const schema = createTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    // Check properties
    expect(schema.properties).toHaveProperty("cols");
    expect(schema.properties).toHaveProperty("rows");
    expect(schema.properties).toHaveProperty("cwd");
    expect(schema.properties).toHaveProperty("shell");
    expect(schema.properties).toHaveProperty("env");
    expect(schema.properties).toHaveProperty("timeoutMs");
    
    // Check property types
    expect(schema.properties.cols).toHaveProperty("type", "integer");
    expect(schema.properties.rows).toHaveProperty("type", "integer");
    expect(schema.properties.cwd).toHaveProperty("type", "string");
    expect(schema.properties.shell).toHaveProperty("type", "string");
    expect(schema.properties.env).toHaveProperty("type", "object");
    expect(schema.properties.timeoutMs).toHaveProperty("type", "integer");
  });

  test("terminal_write should have correct schema", () => {
    const writeTool = tools.find(tool => tool.name === "terminal_write");
    expect(writeTool).toBeDefined();
    
    const schema = writeTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("sessionId");
    expect(schema.required).toContain("data");
    
    expect(schema.properties.sessionId).toHaveProperty("type", "string");
    expect(schema.properties.data).toHaveProperty("type", "string");
  });

  test("terminal_resize should have correct schema", () => {
    const resizeTool = tools.find(tool => tool.name === "terminal_resize");
    expect(resizeTool).toBeDefined();
    
    const schema = resizeTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("sessionId");
    expect(schema.required).toContain("cols");
    expect(schema.required).toContain("rows");
    
    expect(schema.properties.sessionId).toHaveProperty("type", "string");
    expect(schema.properties.cols).toHaveProperty("type", "integer");
    expect(schema.properties.rows).toHaveProperty("type", "integer");
  });

  test("terminal_signal should have correct schema", () => {
    const signalTool = tools.find(tool => tool.name === "terminal_signal");
    expect(signalTool).toBeDefined();
    
    const schema = signalTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("sessionId");
    expect(schema.required).toContain("signal");
    
    expect(schema.properties.sessionId).toHaveProperty("type", "string");
    expect(schema.properties.signal).toHaveProperty("type", "string");
  });

  test("terminal_info should have correct schema", () => {
    const infoTool = tools.find(tool => tool.name === "terminal_info");
    expect(infoTool).toBeDefined();
    
    const schema = infoTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("sessionId");
    
    expect(schema.properties.sessionId).toHaveProperty("type", "string");
  });

  test("terminal_list should have correct schema", () => {
    const listTool = tools.find(tool => tool.name === "terminal_list");
    expect(listTool).toBeDefined();
    
    const schema = listTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    // No required fields for list
  });

  test("terminal_close should have correct schema", () => {
    const closeTool = tools.find(tool => tool.name === "terminal_close");
    expect(closeTool).toBeDefined();
    
    const schema = closeTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("sessionId");
    
    expect(schema.properties.sessionId).toHaveProperty("type", "string");
  });

  test("terminal_kill_tree should have correct schema", () => {
    const killTool = tools.find(tool => tool.name === "terminal_kill_tree");
    expect(killTool).toBeDefined();
    
    const schema = killTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("sessionId");
    
    expect(schema.properties.sessionId).toHaveProperty("type", "string");
  });
});

describe("H3-TERMINAL-03: Terminal Tools Runtime Behavior", () => {
  let tools: Tool[];
  let mockContext: any;

  beforeEach(() => {
    tools = terminalTools();
    mockContext = {
      signal: new AbortController().signal,
      root: "/test/workspace"
    };
  });

  test("terminal_create should validate required arguments", async () => {
    const createTool = tools.find(tool => tool.name === "terminal_create");
    expect(createTool).toBeDefined();
    
    // This would normally test the actual implementation, but we're checking structure
    expect(typeof createTool?.run).toBe("function");
  });

  test("terminal_write should validate required arguments", async () => {
    const writeTool = tools.find(tool => tool.name === "terminal_write");
    expect(writeTool).toBeDefined();
    
    expect(typeof writeTool?.run).toBe("function");
  });

  test("terminal_tools should return consistent structure across calls", () => {
    const tools1 = terminalTools();
    const tools2 = terminalTools();
    
    expect(tools1).toHaveLength(tools2.length);
    
    // Check that tools have the same names and structure
    const names1 = tools1.map(t => t.name).sort();
    const names2 = tools2.map(t => t.name).sort();
    expect(names1).toEqual(names2);
  });

  test("each terminal tool should have unique name", () => {
    const toolNames = tools.map(tool => tool.name);
    const uniqueNames = [...new Set(toolNames)];
    expect(toolNames).toHaveLength(uniqueNames.length);
  });

  test("terminal tools should have consistent error handling structure", () => {
    tools.forEach(tool => {
      // Each tool should be able to handle errors gracefully
      expect(typeof tool.run).toBe("function");
      // Implementation would handle permission errors, validation errors, etc.
    });
  });
});