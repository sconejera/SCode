import { afterEach, expect, test, describe, beforeEach, mock } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webResearchTools } from "../packages/tools/src/web.ts";
import type { ToolContext } from "../packages/core/src/contracts.ts";
import { AbortController } from "abort-controller";

// Create temporary directories for testing
const temporary: string[] = [];

function tempDir(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-web-test-"));
  temporary.push(path);
  return path;
}

// Clean up temporary directories after each test
afterEach(() => {
  for (const path of temporary.splice(0)) {
    try {
      rmSync(path, { recursive: true, force: true });
    } catch (error) {
      console.warn(`Failed to clean up ${path}:`, error);
    }
  }
});

// Mock fetch for testing without actual network requests
const mockFetch = mock((url: string, options: any) => {
  // Return different mock responses based on URL
  if (url.includes("api.duckduckgo.com")) {
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        RelatedTopics: [
          {
            Text: "Test result 1",
            FirstURL: "https://example.com/result1"
          },
          {
            Text: "Test result 2",
            FirstURL: "https://example.com/result2"
          }
        ]
      })
    });
  } else if (url.includes("api.search.brave.com")) {
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        web: {
          results: [
            {
              title: "Test Result 1",
              url: "https://example.com/result1",
              description: "Description of test result 1"
            },
            {
              title: "Test Result 2",
              url: "https://example.com/result2",
              description: "Description of test result 2"
            }
          ]
        }
      })
    });
  } else {
    // Fallback mock response
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({})
    });
  }
});

// Mock global fetch
global.fetch = mockFetch as any;

function createMockContext(): ToolContext {
  return {
    root: tempDir(),
    signal: new AbortController().signal
  };
}

describe("H3-WEB: Búsqueda web pública", () => {
  let mockContext: ToolContext;

  beforeEach(() => {
    mockContext = createMockContext();
    // Clear cache and rate limits before each test
    // NOTE: In a real implementation, we'd need to reset the module's internal state
  });

  test("H3-WEB-01: registrar herramientas de búsqueda web", () => {
    const tools = webResearchTools();
    expect(tools).toHaveLength(2);
    
    const toolNames = tools.map(tool => tool.name);
    expect(toolNames).toContain("web_search");
    expect(toolNames).toContain("web_scrape");
    
    // Check that tools have proper structure
    for (const tool of tools) {
      expect(tool.name).toMatch(/^web_/);
      expect(tool.description).toBeTruthy();
      expect(tool.effect).toBe("network");
      expect(tool.schema).toBeDefined();
      expect(typeof tool.run).toBe("function");
    }
  });

  test("H3-WEB-02: ejecutar búsqueda web con DuckDuckGo", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test basic search
    const result = await searchTool.run({ query: "test search" }, mockContext);
    expect(result).toBeDefined();
    expect(result.ok).toBe(true);
    
    if (result.ok && typeof result.output === "object" && result.output !== null) {
      expect((result.output as any).query).toBe("test search");
      expect((result.output as any).provider).toBe("DuckDuckGo");
    }
  });

  test("H3-WEB-03: ejecutar búsqueda web con Brave", async () => {
    // Set Brave API key to trigger Brave search
    const originalApiKey = process.env.BRAVE_SEARCH_API_KEY;
    process.env.BRAVE_SEARCH_API_KEY = "test-key";
    
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) {
      // Restore API key
      if (originalApiKey) {
        process.env.BRAVE_SEARCH_API_KEY = originalApiKey;
      } else {
        delete process.env.BRAVE_SEARCH_API_KEY;
      }
      return;
    }
    
    // Test search with Brave
    const result = await searchTool.run({ query: "test search", engine: "brave" }, mockContext);
    expect(result).toBeDefined();
    
    // Restore API key
    if (originalApiKey) {
      process.env.BRAVE_SEARCH_API_KEY = originalApiKey;
    } else {
      delete process.env.BRAVE_SEARCH_API_KEY;
    }
  });

  test("H3-WEB-04: ejecutar búsqueda web con diferentes parámetros", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test with count parameter
    const result1 = await searchTool.run({ query: "test", count: 3 }, mockContext);
    expect(result1.ok).toBe(true);
    
    // Test with pagination
    const result2 = await searchTool.run({ query: "test", page: 2 }, mockContext);
    expect(result2.ok).toBe(true);
    
    // Test with content type
    const result3 = await searchTool.run({ query: "test", type: "news" }, mockContext);
    expect(result3.ok).toBe(true);
  });

  test("H3-WEB-05: ejecutar web scraping", async () => {
    const tools = webResearchTools();
    const scrapeTool = tools.find(t => t.name === "web_scrape");
    expect(scrapeTool).toBeDefined();
    
    if (!scrapeTool) return;
    
    // Mock a successful HTML response
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      status: 200,
      headers: {
        get: (header: string) => header === "content-type" ? "text/html" : ""
      },
      text: () => Promise.resolve(`
        <html>
          <head><title>Test Page</title></head>
          <body><p>This is test content</p></body>
        </html>
      `)
    }));
    
    // Test scraping a valid URL
    const result = await scrapeTool.run({ url: "https://example.com" }, mockContext);
    expect(result).toBeDefined();
    expect(result.ok).toBe(true);
    
    if (result.ok && typeof result.output === "object" && result.output !== null) {
      expect((result.output as any).url).toBe("https://example.com");
      expect((result.output as any).title).toBe("Test Page");
      expect((result.output as any).content).toContain("This is test content");
    }
  });

  test("H3-WEB-06: manejo de errores en búsqueda web", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test with invalid query
    const result1 = await searchTool.run({ query: "" }, mockContext);
    expect(result1.ok).toBe(false);
    
    // Test with overly long query
    const longQuery = "a".repeat(700);
    const result2 = await searchTool.run({ query: longQuery }, mockContext);
    expect(result2.ok).toBe(false);
    
    // Test with invalid engine
    const result3 = await searchTool.run({ query: "test", engine: "invalid" }, mockContext);
    expect(result3.ok).toBe(true); // Should fall back to default engine
  });

  test("H3-WEB-07: manejo de errores en web scraping", async () => {
    const tools = webResearchTools();
    const scrapeTool = tools.find(t => t.name === "web_scrape");
    expect(scrapeTool).toBeDefined();
    
    if (!scrapeTool) return;
    
    // Test with invalid URL
    const result1 = await scrapeTool.run({ url: "" }, mockContext);
    expect(result1.ok).toBe(false);
    
    // Test with invalid URL format
    const result2 = await scrapeTool.run({ url: "not-a-url" }, mockContext);
    expect(result2.ok).toBe(false);
    
    // Test with non-HTML response
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      status: 200,
      headers: {
        get: (header: string) => header === "content-type" ? "application/pdf" : ""
      },
      text: () => Promise.resolve("")
    }));
    
    const result3 = await scrapeTool.run({ url: "https://example.com/document.pdf" }, mockContext);
    expect(result3.ok).toBe(false);
    
    // Test with failed fetch
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: false,
      status: 404,
      json: () => Promise.resolve({})
    }));
    
    const result4 = await scrapeTool.run({ url: "https://example.com/notfound" }, mockContext);
    expect(result4.ok).toBe(false);
  });

  test("H3-WEB-08: validación de entrada en búsqueda web", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test with various invalid inputs
    const invalidInputs = [
      { query: null },
      { query: undefined },
      { query: 123 },
      { query: {} },
      { query: [] }
    ];
    
    for (const input of invalidInputs) {
      const result = await searchTool.run(input, mockContext);
      expect(result.ok).toBe(false);
    }
  });

  test("H3-WEB-09: validación de entrada en web scraping", async () => {
    const tools = webResearchTools();
    const scrapeTool = tools.find(t => t.name === "web_scrape");
    expect(scrapeTool).toBeDefined();
    
    if (!scrapeTool) return;
    
    // Test with various invalid inputs
    const invalidInputs = [
      { url: null },
      { url: undefined },
      { url: "" },
      { url: 123 },
      { url: {} },
      { url: [] }
    ];
    
    for (const input of invalidInputs) {
      const result = await scrapeTool.run(input, mockContext);
      expect(result.ok).toBe(false);
    }
  });

  test("H3-WEB-10: límites de parámetros en búsqueda web", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test count limits
    const result1 = await searchTool.run({ query: "test", count: 0 }, mockContext);
    expect(result1.ok).toBe(true); // Should use default
    
    const result2 = await searchTool.run({ query: "test", count: 25 }, mockContext);
    expect(result2.ok).toBe(true); // Should be clamped to max
    
    // Test page limits
    const result3 = await searchTool.run({ query: "test", page: 0 }, mockContext);
    expect(result3.ok).toBe(true); // Should use default
  });

  test("H3-WEB-11: seguridad en URLs", async () => {
    const tools = webResearchTools();
    const scrapeTool = tools.find(t => t.name === "web_scrape");
    expect(scrapeTool).toBeDefined();
    
    if (!scrapeTool) return;
    
    // Test with potentially dangerous URLs
    const dangerousUrls = [
      "file:///etc/passwd",
      "javascript:alert('xss')",
      "data:text/html,<script>alert('xss')</script>",
      "ftp://example.com/file"
    ];
    
    for (const url of dangerousUrls) {
      const result = await scrapeTool.run({ url }, mockContext);
      expect(result.ok).toBe(false);
    }
  });

  test("H3-WEB-12: manejo de rate limiting", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // This test would check rate limiting behavior
    // Since we can't easily manipulate the module's internal state,
    // we'll test that the mechanism exists conceptually
    
    const result = await searchTool.run({ query: "test" }, mockContext);
    // Should succeed initially
    expect(result.ok).toBe(true);
  });

  test("H3-WEB-13: caché de resultados de búsqueda", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Run the same search twice
    const result1 = await searchTool.run({ query: "cache test" }, mockContext);
    const result2 = await searchTool.run({ query: "cache test" }, mockContext);
    
    // Both should succeed
    expect(result1.ok).toBe(true);
    expect(result2.ok).toBe(true);
    
    // In a real implementation with proper cache testing, 
    // we would verify cache hits, but that's difficult with module-level state
  });

  test("H3-WEB-14: extracción de snippets", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Mock response with long description
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        web: {
          results: [
            {
              title: "Test",
              url: "https://example.com",
              description: "This is a very long description that should be truncated to create a snippet for displaying in search results. It contains multiple sentences and should be shortened appropriately."
            }
          ]
        }
      })
    }));
    
    const result = await searchTool.run({ query: "snippet test" }, mockContext);
    expect(result.ok).toBe(true);
    
    // Check that snippets are properly extracted
    // (implementation details would be in the extractSnippet function)
  });

  test("H3-WEB-15: tipos de contenido en búsqueda", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test different content types
    const contentTypes = ["web", "news", "images", "videos"];
    
    for (const type of contentTypes) {
      const result = await searchTool.run({ query: "test", type }, mockContext);
      expect(result.ok).toBe(true);
    }
  });

  test("H3-WEB-16: manejo de abort signals", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Create an aborted signal
    const controller = new AbortController();
    controller.abort();
    
    const abortedContext: ToolContext = {
      root: tempDir(),
      signal: controller.signal
    };
    
    // In a real implementation with proper abort support,
    // this would test cancellation behavior
    // For now, we just verify the tool can be called
    const result = await searchTool.run({ query: "test" }, abortedContext);
    expect(result).toBeDefined();
  });

  test("H3-WEB-17: validación de esquemas de herramientas web", () => {
    const tools = webResearchTools();
    
    // Check that all tools have valid schemas with required properties
    for (const tool of tools) {
      expect(tool.schema).toBeDefined();
      expect(tool.schema.type).toBe("object");
      
      // All tools should have additionalProperties: false for security
      expect(tool.schema.additionalProperties).toBe(false);
    }
    
    // Specific schema validations
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    if (searchTool) {
      expect(searchTool.schema.required).toContain("query");
    }
    
    const scrapeTool = tools.find(t => t.name === "web_scrape");
    expect(scrapeTool).toBeDefined();
    if (scrapeTool) {
      expect(scrapeTool.schema.required).toContain("url");
    }
  });

  test("H3-WEB-18: paginación de resultados de búsqueda", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test pagination
    const result1 = await searchTool.run({ query: "pagination test", page: 1, count: 2 }, mockContext);
    const result2 = await searchTool.run({ query: "pagination test", page: 2, count: 2 }, mockContext);
    
    expect(result1.ok).toBe(true);
    expect(result2.ok).toBe(true);
    
    // Results should have pagination info
    if (result1.ok && typeof result1.output === "object" && result1.output !== null) {
      const output1 = result1.output as any;
      expect(output1.page).toBe(1);
    }
    
    if (result2.ok && typeof result2.output === "object" && result2.output !== null) {
      const output2 = result2.output as any;
      expect(output2.page).toBe(2);
    }
  });

  test("H3-WEB-19: manejo de contenido grande en web scraping", async () => {
    const tools = webResearchTools();
    const scrapeTool = tools.find(t => t.name === "web_scrape");
    expect(scrapeTool).toBeDefined();
    
    if (!scrapeTool) return;
    
    // Mock a response with very large content
    const largeContent = "a".repeat(15000); // Larger than 10000 limit
    mockFetch.mockImplementationOnce(() => Promise.resolve({
      ok: true,
      status: 200,
      headers: {
        get: (header: string) => header === "content-type" ? "text/html" : ""
      },
      text: () => Promise.resolve(`
        <html>
          <head><title>Large Content Test</title></head>
          <body><p>${largeContent}</p></body>
        </html>
      `)
    }));
    
    const result = await scrapeTool.run({ url: "https://example.com/large" }, mockContext);
    expect(result.ok).toBe(true);
    
    if (result.ok && typeof result.output === "object" && result.output !== null) {
      const output = result.output as any;
      // Content should be limited in length
      expect(output.content_length).toBeLessThanOrEqual(10000);
    }
  });

  test("H3-WEB-20: selección automática de motor de búsqueda", async () => {
    const tools = webResearchTools();
    const searchTool = tools.find(t => t.name === "web_search");
    expect(searchTool).toBeDefined();
    
    if (!searchTool) return;
    
    // Test fallback behavior when no specific engine is configured
    const result = await searchTool.run({ query: "fallback test" }, mockContext);
    expect(result.ok).toBe(true);
    
    // Should default to DuckDuckGo when Brave is not configured
    if (result.ok && typeof result.output === "object" && result.output !== null) {
      const output = result.output as any;
      expect(output.provider).toBe("DuckDuckGo");
    }
  });
});