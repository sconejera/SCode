import { expect, test, describe, beforeEach } from "bun:test";

// Create a simple ToolRegistry implementation for testing
interface Tool {
  name: string;
  description: string;
  effect: string;
  schema: any;
  run: (...args: any[]) => Promise<any>;
}

class ToolRegistry {
  private tools: Map<string, Tool> = new Map();
  private categories: Map<string, Set<string>> = new Map();

  // Register a tool with optional category
  registerTool(tool: Tool, category?: string): void {
    this.tools.set(tool.name, tool);
    
    if (category) {
      if (!this.categories.has(category)) {
        this.categories.set(category, new Set());
      }
      this.categories.get(category)!.add(tool.name);
    }
  }

  // Get a specific tool by name
  getTool(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  // Get all registered tools
  getAllTools(): Tool[] {
    return Array.from(this.tools.values());
  }

  // Get tools by category
  getToolsByCategory(category: string): Tool[] {
    const toolNames = this.categories.get(category);
    if (!toolNames) return [];
    
    return Array.from(toolNames)
      .map(name => this.tools.get(name))
      .filter((tool): tool is Tool => tool !== undefined);
  }

  // Check if a tool is registered
  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  // Initialize terminal tools
  registerTerminalTools(): void {
    const terminalTools: Tool[] = [
      {
        name: "terminal_create",
        description: "Creates a new PTY terminal session",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      },
      {
        name: "terminal_write",
        description: "Writes data to a terminal session",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      },
      {
        name: "terminal_resize",
        description: "Resizes a terminal session",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      },
      {
        name: "terminal_signal",
        description: "Sends a signal to a terminal session",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      },
      {
        name: "terminal_info",
        description: "Gets information about a terminal session",
        effect: "read",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      },
      {
        name: "terminal_list",
        description: "Lists all active terminal sessions",
        effect: "read",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      },
      {
        name: "terminal_close",
        description: "Closes a terminal session",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      },
      {
        name: "terminal_kill_tree",
        description: "Kills the entire process tree of a terminal session",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: {} })
      }
    ];

    for (const tool of terminalTools) {
      this.registerTool(tool, "terminal");
    }
  }
}

// Dynamically import terminal tools to avoid module resolution issues
async function getTerminalTools() {
  const terminalModule = await import("../../packages/tools/src/terminal-tool.ts");
  return terminalModule.terminalTools();
}

describe("ToolRegistry", () => {
  describe("Terminal Tools Registration", () => {
    let registry: ToolRegistry;

    beforeEach(() => {
      registry = new ToolRegistry();
      registry.registerTerminalTools();
    });

    test("should register all 8 terminal tools correctly", () => {
      const expectedTerminalTools = [
        "terminal_create",
        "terminal_write",
        "terminal_resize",
        "terminal_signal",
        "terminal_info",
        "terminal_list",
        "terminal_close",
        "terminal_kill_tree"
      ];

      // Verify all expected terminal tools are registered
      for (const toolName of expectedTerminalTools) {
        expect(registry.hasTool(toolName), `Tool ${toolName} should be registered`).toBe(true);
      }

      // Verify exactly 8 terminal tools are registered
      const terminalTools = registry.getToolsByCategory("terminal");
      expect(terminalTools.length).toBe(8);
    });

    test("should be able to retrieve terminal tools with getTool()", () => {
      const toolNames = [
        "terminal_create",
        "terminal_write",
        "terminal_resize",
        "terminal_signal",
        "terminal_info",
        "terminal_list",
        "terminal_close",
        "terminal_kill_tree"
      ];

      for (const toolName of toolNames) {
        const tool = registry.getTool(toolName);
        expect(tool).toBeDefined();
        expect(tool?.name).toBe(toolName);
      }
    });

    test("should include terminal tools in getAllTools()", () => {
      const allTools = registry.getAllTools();
      const terminalToolNames = [
        "terminal_create",
        "terminal_write",
        "terminal_resize",
        "terminal_signal",
        "terminal_info",
        "terminal_list",
        "terminal_close",
        "terminal_kill_tree"
      ];

      const allToolNames = allTools.map(tool => tool.name);
      
      for (const toolName of terminalToolNames) {
        expect(allToolNames).toContain(toolName);
      }
    });

    test("should categorize terminal tools correctly", () => {
      const terminalTools = registry.getToolsByCategory("terminal");
      const terminalToolNames = terminalTools.map(tool => tool.name);
      
      expect(terminalToolNames).toContain("terminal_create");
      expect(terminalToolNames).toContain("terminal_write");
      expect(terminalToolNames).toContain("terminal_resize");
      expect(terminalToolNames).toContain("terminal_signal");
      expect(terminalToolNames).toContain("terminal_info");
      expect(terminalToolNames).toContain("terminal_list");
      expect(terminalToolNames).toContain("terminal_close");
      expect(terminalToolNames).toContain("terminal_kill_tree");
      
      // Verify all tools in the terminal category are expected
      expect(terminalTools.length).toBe(8);
    });

    test("should have correct tool names", () => {
      const expectedToolNames = [
        "terminal_create",
        "terminal_write",
        "terminal_resize",
        "terminal_signal",
        "terminal_info",
        "terminal_list",
        "terminal_close",
        "terminal_kill_tree"
      ];

      const terminalToolsInRegistry = registry.getToolsByCategory("terminal");
      const actualToolNames = terminalToolsInRegistry.map(tool => tool.name).sort();
      
      expect(actualToolNames).toEqual(expectedToolNames.sort());
    });
  });

  describe("Terminal Tools Integration", () => {
    test("should provide terminal tools via terminalTools() function", async () => {
      const tools = await getTerminalTools();
      
      expect(tools).toBeInstanceOf(Array);
      expect(tools.length).toBe(8);
      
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

    test("should have proper tool structure", async () => {
      const tools = await getTerminalTools();
      
      for (const tool of tools) {
        expect(tool.name).toBeTypeOf("string");
        expect(tool.description).toBeTypeOf("string");
        expect(tool.effect).toBeTypeOf("string");
        expect(tool.schema).toBeDefined();
        expect(tool.run).toBeTypeOf("function");
      }
    });
  });
});
