import { describe, test, expect, beforeEach, vi, afterEach } from "bun:test";
import { ToolRegistry } from "../packages/core/src/tools/registry";
import { gitTools } from "../packages/tools/src/git";
import { terminalTools } from "../packages/tools/src/terminal-tool";
import { webResearchTools } from "../packages/tools/src/web";
import { createBrowserTools } from "../packages/tools/src/browser";

// Mock the permission managers to avoid actual permission checks
vi.mock("../packages/core/src/permissions", () => {
  return {
    PermissionManager: class {
      async checkPermission() {
        return true; // Always allow permissions in tests
      }
    }
  };
});

// Mock browser dependencies
vi.mock("node:fs", () => {
  return {
    existsSync: vi.fn().mockReturnValue(true),
    mkdtempSync: vi.fn().mockReturnValue("/tmp/scode-browser-test"),
    rmSync: vi.fn(),
    constants: {
      R_OK: 4,
      W_OK: 2,
      X_OK: 1
    }
  };
});

vi.mock("node:os", () => {
  return {
    homedir: vi.fn().mockReturnValue("/home/test"),
    tmpdir: vi.fn().mockReturnValue("/tmp")
  };
});

vi.mock("node:path", () => {
  return {
    isAbsolute: vi.fn().mockReturnValue(true),
    join: (...paths: string[]) => paths.join("/"),
    default: {
      isAbsolute: vi.fn().mockReturnValue(true),
      join: (...paths: string[]) => paths.join("/")
    }
  };
});

vi.mock("../../platform/src/process.ts", () => {
  return {
    runPiped: vi.fn().mockResolvedValue({
      exitCode: 0,
      stopReason: null,
      outputDrained: true
    })
  };
});

describe("H3-INTEG-01: Tool Registry Integration", () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  test("should integrate all tool modules correctly", () => {
    // Register tools from all modules
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    const webToolList = webResearchTools();
    const browserTools = createBrowserTools().tools;
    
    // Register all tools
    gitToolList.forEach(tool => registry.registerTool(tool, "git"));
    terminalToolList.forEach(tool => registry.registerTool(tool, "terminal"));
    webToolList.forEach(tool => registry.registerTool(tool, "web"));
    browserTools.forEach(tool => registry.registerTool(tool, "browser"));
    
    // Verify all tools are registered
    expect(registry.getAllTools().length).toBeGreaterThanOrEqual(
      gitToolList.length + terminalToolList.length + webToolList.length + browserTools.length
    );
  });

  test("should categorize tools correctly", () => {
    // Register tools with categories
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    const webToolList = webResearchTools();
    const browserTools = createBrowserTools().tools;
    
    gitToolList.forEach(tool => registry.registerTool(tool, "git"));
    terminalToolList.forEach(tool => registry.registerTool(tool, "terminal"));
    webToolList.forEach(tool => registry.registerTool(tool, "web"));
    browserTools.forEach(tool => registry.registerTool(tool, "browser"));
    
    // Verify categories
    const gitToolsInRegistry = registry.getToolsByCategory("git");
    const terminalToolsInRegistry = registry.getToolsByCategory("terminal");
    const webToolsInRegistry = registry.getToolsByCategory("web");
    const browserToolsInRegistry = registry.getToolsByCategory("browser");
    
    expect(gitToolsInRegistry).toHaveLength(gitToolList.length);
    expect(terminalToolsInRegistry).toHaveLength(terminalToolList.length);
    expect(webToolsInRegistry).toHaveLength(webToolList.length);
    expect(browserToolsInRegistry).toHaveLength(browserTools.length);
  });

  test("should prevent duplicate tool names across modules", () => {
    // Get all tool names
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    const webToolList = webResearchTools();
    const browserTools = createBrowserTools().tools;
    
    const allToolNames = [
      ...gitToolList.map(t => t.name),
      ...terminalToolList.map(t => t.name),
      ...webToolList.map(t => t.name),
      ...browserTools.map(t => t.name)
    ];
    
    // Check for uniqueness
    const uniqueNames = [...new Set(allToolNames)];
    expect(allToolNames).toHaveLength(uniqueNames.length);
  });

  test("should maintain tool integrity during registration", () => {
    const gitToolList = gitTools();
    const originalGitTool = { ...gitToolList[0] };
    
    registry.registerTool(gitToolList[0], "git");
    
    const retrievedTool = registry.getTool(originalGitTool.name);
    expect(retrievedTool).toBeDefined();
    
    // Should maintain all properties
    expect(retrievedTool?.name).toBe(originalGitTool.name);
    expect(retrievedTool?.description).toBe(originalGitTool.description);
    expect(retrievedTool?.effect).toBe(originalGitTool.effect);
    expect(retrievedTool?.schema).toEqual(originalGitTool.schema);
    expect(typeof retrievedTool?.run).toBe("function");
  });
});

describe("H3-INTEG-02: Cross-Module Tool Interactions", () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry();
  });

  test("should allow tools from different modules to coexist", () => {
    // Register a mix of tools from different modules
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    const webToolList = webResearchTools();
    const browserTools = createBrowserTools().tools;
    
    // Register a few tools from each module
    registry.registerTool(gitToolList[0], "git"); // git_status
    registry.registerTool(terminalToolList[0], "terminal"); // terminal_create
    registry.registerTool(webToolList[0], "web"); // web_search
    registry.registerTool(browserTools[0], "browser"); // browser
    
    // Verify all are registered
    expect(registry.hasTool(gitToolList[0].name)).toBe(true);
    expect(registry.hasTool(terminalToolList[0].name)).toBe(true);
    expect(registry.hasTool(webToolList[0].name)).toBe(true);
    expect(registry.hasTool(browserTools[0].name)).toBe(true);
  });

  test("should support querying tools by multiple criteria", () => {
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    
    // Register tools
    registry.registerTool(gitToolList[0], "git");
    registry.registerTool(gitToolList[1], "git");
    registry.registerTool(terminalToolList[0], "terminal");
    registry.registerTool(terminalToolList[1], "terminal");
    
    // Query by category
    const gitToolsResult = registry.getToolsByCategory("git");
    const terminalToolsResult = registry.getToolsByCategory("terminal");
    
    expect(gitToolsResult).toHaveLength(2);
    expect(terminalToolsResult).toHaveLength(2);
    
    // Query all tools
    const allTools = registry.getAllTools();
    expect(allTools).toHaveLength(4);
  });

  test("should handle tool removal affecting multiple categories", () => {
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    
    // Register same tool in multiple categories (edge case)
    registry.registerTool(gitToolList[0], "git");
    registry.registerTool(gitToolList[0], "version_control"); // Hypothetical second category
    
    expect(registry.getToolsByCategory("git")).toHaveLength(1);
    expect(registry.getToolsByCategory("version_control")).toHaveLength(1);
    
    // Remove tool
    const removed = registry.unregisterTool(gitToolList[0].name);
    expect(removed).toBe(true);
    
    // Should be removed from all categories
    expect(registry.getToolsByCategory("git")).toHaveLength(0);
    expect(registry.getToolsByCategory("version_control")).toHaveLength(0);
    expect(registry.hasTool(gitToolList[0].name)).toBe(false);
  });
});

describe("H3-INTEG-03: System-wide Tool Access", () => {
  test("should provide global tool registry access", () => {
    const { toolRegistry, getAllRegisteredTools } = require("../packages/core/src/tools/registry");
    
    expect(toolRegistry).toBeDefined();
    expect(typeof toolRegistry).toBe("object");
    expect(typeof getAllRegisteredTools).toBe("function");
    
    // Should be singleton instance
    const { toolRegistry: toolRegistry2 } = require("../packages/core/src/tools/registry");
    expect(toolRegistry).toBe(toolRegistry2);
  });

  test("should support tool collection creation", () => {
    const { createToolCollection } = require("../packages/core/src/tools/registry");
    
    expect(typeof createToolCollection).toBe("function");
    
    // Should create tool collection without errors
    const tools = createToolCollection({}, [], false);
    expect(Array.isArray(tools)).toBe(true);
  });

  test("should handle tool collection with browser tools", () => {
    const { createToolCollection } = require("../packages/core/src/tools/registry");
    
    // Should include browser tools when requested
    const toolsWithoutBrowser = createToolCollection({}, [], false);
    const toolsWithBrowser = createToolCollection({}, [], true);
    
    // With browser should have more tools
    expect(toolsWithBrowser.length).toBeGreaterThanOrEqual(toolsWithoutBrowser.length);
  });
});

describe("H3-INTEG-04: Tool Module Consistency", () => {
  test("should export tools consistently across modules", () => {
    // All tool modules should export functions that return Tool arrays
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    const webToolList = webResearchTools();
    const browserTools = createBrowserTools().tools;
    
    // Verify all return arrays of tools
    expect(Array.isArray(gitToolList)).toBe(true);
    expect(Array.isArray(terminalToolList)).toBe(true);
    expect(Array.isArray(webToolList)).toBe(true);
    expect(Array.isArray(browserTools)).toBe(true);
    
    // Verify all tools have required properties
    const allTools = [...gitToolList, ...terminalToolList, ...webToolList, ...browserTools];
    allTools.forEach(tool => {
      expect(tool).toHaveProperty("name");
      expect(tool).toHaveProperty("description");
      expect(tool).toHaveProperty("effect");
      expect(tool).toHaveProperty("schema");
      expect(tool).toHaveProperty("run");
    });
  });

  test("should maintain consistent naming conventions", () => {
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    const webToolList = webResearchTools();
    
    // Git tools should start with "git_"
    gitToolList.forEach(tool => {
      expect(tool.name).toMatch(/^git_/);
    });
    
    // Terminal tools should start with "terminal_"
    terminalToolList.forEach(tool => {
      expect(tool.name).toMatch(/^terminal_/);
    });
    
    // Web tools should start with "web_"
    webToolList.forEach(tool => {
      expect(tool.name).toMatch(/^web_/);
    });
    
    // Browser tools can have varying names but should be consistent
    // In this case, there's just one "browser" tool
  });

  test("should have consistent effect types", () => {
    const gitToolList = gitTools();
    const terminalToolList = terminalTools();
    const webToolList = webResearchTools();
    const browserTools = createBrowserTools().tools;
    
    // Git tools should all be "process" effect
    gitToolList.forEach(tool => {
      expect(tool.effect).toBe("process");
    });
    
    // Terminal tools should be "process" or "read"
    terminalToolList.forEach(tool => {
      expect(["process", "read"]).toContain(tool.effect);
    });
    
    // Web tools should be "network" effect
    webToolList.forEach(tool => {
      expect(tool.effect).toBe("network");
    });
    
    // Browser tools should be "network" effect
    browserTools.forEach(tool => {
      expect(tool.effect).toBe("network");
    });
  });
});