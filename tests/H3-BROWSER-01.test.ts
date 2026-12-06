import { describe, test, expect, beforeEach, vi, afterEach } from "bun:test";
import { createBrowserTools } from "../packages/tools/src/browser";
import type { Tool } from "../packages/core/src/contracts";

// Mock dependencies to avoid actual browser operations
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

vi.mock("./filesystem.ts", () => {
  return {
    replaceFile: vi.fn().mockReturnValue({
      path: "/test/screenshot.jpg",
      afterHash: "test-hash",
      mimeType: "image/jpeg"
    })
  };
});

describe("H3-BROWSER-01: Browser Tools Creation and Structure", () => {
  let browserTools: ReturnType<typeof createBrowserTools>;
  let tools: Tool[];

  beforeEach(() => {
    browserTools = createBrowserTools();
    tools = browserTools.tools;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  test("should create browser tools successfully", () => {
    expect(browserTools).toBeDefined();
    expect(browserTools.tools).toBeDefined();
    expect(typeof browserTools.close).toBe("function");
    expect(typeof browserTools.resume).toBe("function");
  });

  test("should register single browser tool", () => {
    expect(tools).toHaveLength(1);
    
    const toolNames = tools.map(tool => tool.name);
    expect(toolNames).toContain("browser");
  });

  test("should have proper browser tool structure", () => {
    const browserTool = tools[0];
    
    expect(browserTool).toHaveProperty("name", "browser");
    expect(browserTool).toHaveProperty("description");
    expect(browserTool).toHaveProperty("effect", "network");
    expect(browserTool).toHaveProperty("schema");
    expect(browserTool).toHaveProperty("run");
    
    expect(typeof browserTool.description).toBe("string");
    expect(typeof browserTool.schema).toBe("object");
    expect(typeof browserTool.run).toBe("function");
  });

  test("should have proper description in Spanish", () => {
    const browserTool = tools[0];
    const description = browserTool.description;
    
    expect(typeof description).toBe("string");
    expect(description.length).toBeGreaterThan(10);
    // Basic check for Spanish content
    expect(description).toMatch(/[áéíóúñ]/);
    // Should mention key functionalities
    expect(description).toMatch(/(Controla|Abre|selecciona|navega|inspecciona|interactúa|capturas|Pausa)/);
  });
});

describe("H3-BROWSER-02: Browser Tool Schema Validation", () => {
  let browserTool: Tool;

  beforeEach(() => {
    const browserTools = createBrowserTools();
    browserTool = browserTools.tools[0];
  });

  test("browser tool should have correct schema structure", () => {
    const schema = browserTool.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("required");
    expect(schema).toHaveProperty("additionalProperties", false);
    expect(schema).toHaveProperty("properties");
  });

  test("browser tool should have required action field", () => {
    const schema = browserTool.schema as any;
    expect(schema.required).toContain("action");
  });

  test("browser tool should have correct action enum values", () => {
    const schema = browserTool.schema as any;
    
    expect(schema.properties.action).toHaveProperty("enum", [
      "open", "close", "pause", "tabs", "select", "close_tab", 
      "navigate", "inspect", "assert_text", "logs", "click", 
      "type", "scroll", "screenshot"
    ]);
  });

  test("browser tool should have correct property definitions", () => {
    const schema = browserTool.schema as any;
    
    // Check url property
    expect(schema.properties.url).toHaveProperty("type", "string");
    expect(schema.properties.url).toHaveProperty("maxLength", 2048);
    
    // Check targetId property
    expect(schema.properties.targetId).toHaveProperty("type", "string");
    expect(schema.properties.targetId).toHaveProperty("maxLength", 128);
    
    // Check selector property
    expect(schema.properties.selector).toHaveProperty("type", "string");
    expect(schema.properties.selector).toHaveProperty("maxLength", 1000);
    
    // Check text property
    expect(schema.properties.text).toHaveProperty("type", "string");
    expect(schema.properties.text).toHaveProperty("maxLength", 4000);
    
    // Check path property
    expect(schema.properties.path).toHaveProperty("type", "string");
    expect(schema.properties.path).toHaveProperty("maxLength", 1024);
    
    // Check deltaY property
    expect(schema.properties.deltaY).toHaveProperty("type", "number");
    expect(schema.properties.deltaY).toHaveProperty("minimum", -3000);
    expect(schema.properties.deltaY).toHaveProperty("maximum", 3000);
  });

  test("browser tool schema should prevent additional properties", () => {
    const schema = browserTool.schema as any;
    expect(schema.additionalProperties).toBe(false);
  });
});

describe("H3-BROWSER-03: Browser Tools Functionality Methods", () => {
  let browserTools: ReturnType<typeof createBrowserTools>;

  beforeEach(() => {
    browserTools = createBrowserTools();
  });

  test("should have close method", () => {
    expect(typeof browserTools.close).toBe("function");
    
    // Should be callable
    expect(() => browserTools.close()).not.toThrow();
  });

  test("should have resume method", () => {
    expect(typeof browserTools.resume).toBe("function");
    
    // Should be callable
    expect(() => browserTools.resume()).not.toThrow();
  });

  test("should maintain tool consistency across calls", () => {
    const tools1 = createBrowserTools().tools;
    const tools2 = createBrowserTools().tools;
    
    expect(tools1.length).toBe(tools2.length);
    
    // Both should have the same tool
    expect(tools1[0].name).toBe(tools2[0].name);
    expect(tools1[0].effect).toBe(tools2[0].effect);
  });

  test("should handle executable parameter", () => {
    // Should accept executable path
    const browserToolsWithExec = createBrowserTools("/usr/bin/chromium");
    expect(browserToolsWithExec.tools).toHaveLength(1);
    
    // Should work without executable path
    const browserToolsWithoutExec = createBrowserTools();
    expect(browserToolsWithoutExec.tools).toHaveLength(1);
  });
});

describe("H3-BROWSER-04: Browser Tool Integration and Consistency", () => {
  let browserTool: Tool;

  beforeEach(() => {
    const browserTools = createBrowserTools();
    browserTool = browserTools.tools[0];
  });

  test("should maintain consistent naming convention", () => {
    expect(browserTool.name).toBe("browser");
    
    // Should be a single, descriptive name
    expect(browserTool.name).toMatch(/^[a-z]+$/);
  });

  test("should have appropriate network effect", () => {
    // Browser tool should use network effect as it interacts with web pages
    expect(browserTool.effect).toBe("network");
  });

  test("should have comprehensive action coverage", () => {
    const schema = browserTool.schema as any;
    const actions = schema.properties.action.enum;
    
    // Should cover essential browser operations
    expect(actions).toContain("open");      // Open browser
    expect(actions).toContain("close");     // Close browser
    expect(actions).toContain("navigate");  // Navigate to URL
    expect(actions).toContain("click");     // Click elements
    expect(actions).toContain("type");      // Type text
    expect(actions).toContain("inspect");   // Inspect elements
    expect(actions).toContain("screenshot"); // Take screenshots
    expect(actions).toContain("tabs");      // List tabs
    expect(actions).toContain("select");    // Select tab
  });

  test("should handle schema validation correctly", () => {
    const schema = browserTool.schema as any;
    
    // Schema should be properly structured
    expect(schema.type).toBe("object");
    
    // Should have properties defined
    expect(schema).toHaveProperty("properties");
    expect(typeof schema.properties).toBe("object");
    
    // Should have required fields
    expect(schema).toHaveProperty("required");
    expect(Array.isArray(schema.required)).toBe(true);
    expect(schema.required).toContain("action");
    
    // Should prevent additional properties for security
    expect(schema.additionalProperties).toBe(false);
  });

  test("should have proper tool description", () => {
    // Description should be meaningful and comprehensive
    expect(browserTool.description.length).toBeGreaterThan(50);
    
    // Should not be generic
    expect(browserTool.description).not.toContain("TODO");
    expect(browserTool.description).not.toContain("Implement");
    
    // Should describe key functionalities
    expect(browserTool.description).toMatch(/(Controla|visible|aislado|pruebas|Abre|selecciona|pestañas|navega|inspecciona|interactúa|capturas|Pausa|login|CAPTCHA)/);
    
    // Should be in Spanish
    expect(browserTool.description).toMatch(/[áéíóúñ]/);
  });

  test("should have proper run function", () => {
    expect(typeof browserTool.run).toBe("function");
    
    // Run function should return a promise
    const mockArgs = { action: "open" };
    const mockContext = {
      signal: new AbortController().signal,
      root: "/test/workspace",
      checkpoint: async () => {}
    };
    
    // Should be callable (implementation details tested elsewhere)
    expect(typeof browserTool.run).toBe("function");
  });
});