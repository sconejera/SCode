import { describe, test, expect, beforeEach, vi, afterEach } from "bun:test";
import { webResearchTools } from "../packages/tools/src/web";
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

// Mock fetch to avoid actual network requests
vi.mock("node-fetch", async () => {
  return {
    default: vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({}),
      text: vi.fn().mockResolvedValue("")
    })
  };
});

describe("H3-WEB-01: Web Research Tools Registration and Structure", () => {
  let tools: Tool[];

  beforeEach(() => {
    tools = webResearchTools();
  });

  test("should register all web research tools", () => {
    expect(tools).toHaveLength(2);
    
    const toolNames = tools.map(tool => tool.name);
    expect(toolNames).toContain("web_search");
    expect(toolNames).toContain("web_scrape");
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
    const searchTool = tools.find(tool => tool.name === "web_search");
    const scrapeTool = tools.find(tool => tool.name === "web_scrape");
    
    expect(searchTool?.effect).toBe("network");
    expect(scrapeTool?.effect).toBe("network");
  });

  test("should have proper descriptions in Spanish", () => {
    const descriptions = tools.map(tool => tool.description);
    
    // Check that descriptions are meaningful and in Spanish
    descriptions.forEach(desc => {
      expect(typeof desc).toBe("string");
      expect(desc.length).toBeGreaterThan(10);
      // Basic check for Spanish content (accented characters)
      expect(desc).toMatch(/[áéíóúñ]/);
    });
  });

  test("should have unique tool names", () => {
    const toolNames = tools.map(tool => tool.name);
    const uniqueNames = [...new Set(toolNames)];
    expect(toolNames).toHaveLength(uniqueNames.length);
  });
});

describe("H3-WEB-02: Web Search Tool Schema Validation", () => {
  let webSearchTool: Tool | undefined;

  beforeEach(() => {
    const tools = webResearchTools();
    webSearchTool = tools.find(tool => tool.name === "web_search");
  });

  test("web_search should have correct schema structure", () => {
    expect(webSearchTool).toBeDefined();
    
    const schema = webSearchTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("required");
    expect(schema).toHaveProperty("additionalProperties", false);
    expect(schema).toHaveProperty("properties");
  });

  test("web_search should have required query field", () => {
    const schema = webSearchTool?.schema as any;
    expect(schema.required).toContain("query");
  });

  test("web_search should have correct property definitions", () => {
    const schema = webSearchTool?.schema as any;
    
    // Check query property
    expect(schema.properties.query).toHaveProperty("type", "string");
    expect(schema.properties.query).toHaveProperty("minLength", 1);
    expect(schema.properties.query).toHaveProperty("maxLength", 600);
    
    // Check count property
    expect(schema.properties.count).toHaveProperty("type", "integer");
    expect(schema.properties.count).toHaveProperty("minimum", 1);
    expect(schema.properties.count).toHaveProperty("maximum", 20);
    expect(schema.properties.count).toHaveProperty("default", 5);
    
    // Check engine property
    expect(schema.properties.engine).toHaveProperty("enum", ["google", "duckduckgo", "brave"]);
    
    // Check type property
    expect(schema.properties.type).toHaveProperty("enum", ["web", "news", "images", "videos"]);
    expect(schema.properties.type).toHaveProperty("default", "web");
    
    // Check page property
    expect(schema.properties.page).toHaveProperty("type", "integer");
    expect(schema.properties.page).toHaveProperty("minimum", 1);
    expect(schema.properties.page).toHaveProperty("default", 1);
  });

  test("web_search schema should prevent additional properties", () => {
    const schema = webSearchTool?.schema as any;
    expect(schema.additionalProperties).toBe(false);
  });
});

describe("H3-WEB-03: Web Scrape Tool Schema Validation", () => {
  let webScrapeTool: Tool | undefined;

  beforeEach(() => {
    const tools = webResearchTools();
    webScrapeTool = tools.find(tool => tool.name === "web_scrape");
  });

  test("web_scrape should have correct schema structure", () => {
    expect(webScrapeTool).toBeDefined();
    
    const schema = webScrapeTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("required");
    expect(schema).toHaveProperty("additionalProperties", false);
    expect(schema).toHaveProperty("properties");
  });

  test("web_scrape should have required url field", () => {
    const schema = webScrapeTool?.schema as any;
    expect(schema.required).toContain("url");
  });

  test("web_scrape should have correct url property definition", () => {
    const schema = webScrapeTool?.schema as any;
    
    expect(schema.properties.url).toHaveProperty("type", "string");
    expect(schema.properties.url).toHaveProperty("maxLength", 2048);
  });

  test("web_scrape schema should prevent additional properties", () => {
    const schema = webScrapeTool?.schema as any;
    expect(schema.additionalProperties).toBe(false);
  });
});

describe("H3-WEB-04: Web Tools Integration and Consistency", () => {
  let tools: Tool[];

  beforeEach(() => {
    tools = webResearchTools();
  }

  test("should maintain consistent naming convention", () => {
    const toolNames = tools.map(tool => tool.name);
    
    // Tool names should be descriptive and follow underscore convention
    toolNames.forEach(name => {
      expect(name).toMatch(/^[a-z_]+$/);
    });
    
    // Should clearly indicate web-related functionality
    const prefixes = toolNames.map(name => name.split("_")[0]);
    expect(prefixes).toContain("web");
  });

  test("should have comprehensive web research coverage", () => {
    const toolNames = tools.map(tool => tool.name);
    
    // Should cover search and scraping functionalities
    expect(toolNames).toContain("web_search");
    expect(toolNames).toContain("web_scrape");
  });

  test("should return consistent tool array structure", () => {
    const tools1 = webResearchTools();
    const tools2 = webResearchTools();
    
    expect(tools1.length).toBe(tools2.length);
    
    // Should have same tools in same order
    for (let i = 0; i < tools1.length; i++) {
      expect(tools1[i].name).toBe(tools2[i].name);
    }
  });

  test("should handle schema validation consistently", () => {
    tools.forEach(tool => {
      const schema = tool.schema as any;
      
      // All schemas should be objects
      expect(schema.type).toBe("object");
      
      // Should have properties defined
      expect(schema).toHaveProperty("properties");
      expect(typeof schema.properties).toBe("object");
      
      // If there are required fields, they should exist in properties
      if (schema.required && Array.isArray(schema.required)) {
        schema.required.forEach((requiredField: string) => {
          expect(schema.properties).toHaveProperty(requiredField);
        });
      }
      
      // Should prevent additional properties for security
      expect(schema.additionalProperties).toBe(false);
    });
  });

  test("should have proper tool descriptions", () => {
    tools.forEach(tool => {
      // Descriptions should be meaningful
      expect(tool.description.length).toBeGreaterThan(20);
      
      // Should not be generic
      expect(tool.description).not.toContain("TODO");
      expect(tool.description).not.toContain("Implement");
      
      // Should describe what the tool does
      expect(tool.description).toMatch(/(Busca|Obtiene|Muestra|Realiza)/);
    });
  });

  test("should have appropriate network effects", () => {
    tools.forEach(tool => {
      // Web research tools should all use network effects
      expect(tool.effect).toBe("network");
    });
  });
});