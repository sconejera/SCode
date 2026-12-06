import type { Tool } from "../contracts.ts";
import { workspaceTools } from "../../../tools/src/workspace.ts";
import { gitTools } from "../../../tools/src/git.ts";
import { terminalTools } from "../../../tools/src/terminal-tool.ts";
import { webResearchTools } from "../../../tools/src/web.ts";
import { createBrowserTools } from "../../../tools/src/browser.ts";
import { skillTools } from "../../../extensions/src/skill-tools.ts";
import type { SkillLibrary } from "../../../extensions/src/skills.ts";

/**
 * Tool Registry
 * Centralized registration of all available tools in SCode
 */

export class ToolRegistry {
  private tools: Map<string, Tool> = new Map();
  private categories: Map<string, Set<string>> = new Map();

  constructor() {
    this.registerCoreTools();
  }

  /**
   * Register all core tools from different modules
   */
  private registerCoreTools(): void {
    // Register workspace tools (file operations)
    const workspaceToolList = workspaceTools();
    for (const tool of workspaceToolList) {
      this.registerTool(tool, "workspace");
    }

    // Register Git tools
    const gitToolList = gitTools();
    for (const tool of gitToolList) {
      this.registerTool(tool, "git");
    }

    // Register terminal tools
    const terminalToolList = terminalTools();
    for (const tool of terminalToolList) {
      this.registerTool(tool, "terminal");
    }

    // Register web research tools
    const webToolList = webResearchTools();
    for (const tool of webToolList) {
      this.registerTool(tool, "web");
    }

    // Register browser tools
    const browserTools = createBrowserTools().tools;
    for (const tool of browserTools) {
      this.registerTool(tool, "browser");
    }

    // Register skill tools
    // Note: skillTools requires parameters, so we'll register them when needed
  }

  /**
   * Register a tool with optional category
   */
  public registerTool(tool: Tool, category?: string): void {
    if (this.tools.has(tool.name)) {
      console.warn(`Tool '${tool.name}' is already registered. Replacing with new implementation.`);
    }
    
    this.tools.set(tool.name, tool);
    
    if (category) {
      if (!this.categories.has(category)) {
        this.categories.set(category, new Set());
      }
      this.categories.get(category)!.add(tool.name);
    }
  }

  /**
   * Register skill tools with required parameters
   */
  public registerSkillTools(library: SkillLibrary, files: () => readonly string[]): void {
    const skillToolList = skillTools(library, files);
    for (const tool of skillToolList) {
      this.registerTool(tool, "skills");
    }
  }

  /**
   * Get a specific tool by name
   */
  public getTool(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  /**
   * Get all registered tools
   */
  public getAllTools(): Tool[] {
    return Array.from(this.tools.values());
  }

  /**
   * Get tools by category
   */
  public getToolsByCategory(category: string): Tool[] {
    const toolNames = this.categories.get(category);
    if (!toolNames) return [];
    
    return Array.from(toolNames)
      .map(name => this.tools.get(name))
      .filter((tool): tool is Tool => tool !== undefined);
  }

  /**
   * Get all tool names
   */
  public getToolNames(): string[] {
    return Array.from(this.tools.keys());
  }

  /**
   * Check if a tool is registered
   */
  public hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  /**
   * Remove a tool from registry
   */
  public unregisterTool(name: string): boolean {
    const hasTool = this.tools.has(name);
    if (hasTool) {
      this.tools.delete(name);
      
      // Remove from categories
      for (const [category, toolNames] of this.categories.entries()) {
        if (toolNames.has(name)) {
          toolNames.delete(name);
          if (toolNames.size === 0) {
            this.categories.delete(category);
          }
        }
      }
    }
    return hasTool;
  }
}

/**
 * Global tool registry instance
 */
export const toolRegistry = new ToolRegistry();

/**
 * Helper function to create tool collections for different contexts
 */
export function createToolCollection(
  library: SkillLibrary,
  touchedFiles: string[],
  includeBrowser: boolean = false
): Tool[] {
  const tools: Tool[] = [
    ...workspaceTools(),
    ...gitTools(),
    ...terminalTools(),
    ...webResearchTools(),
    ...skillTools(library, () => [...touchedFiles])
  ];

  if (includeBrowser) {
    tools.push(...createBrowserTools().tools);
  }

  return tools;
}

/**
 * Export function to get all tools registered in the global registry
 */
export function getAllRegisteredTools(): Tool[] {
  return toolRegistry.getAllTools();
}

export default toolRegistry;
