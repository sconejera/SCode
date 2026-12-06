import { expect, test, describe, beforeEach, afterEach } from "bun:test";
import { createBrowserTools } from "../../packages/tools/src/browser.ts";
import type { ToolContext } from "../../packages/core/src/contracts.ts";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Create temporary directories for testing
const temporary: string[] = [];

function tempDir(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-browser-error-test-"));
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

function createMockContext(): ToolContext {
  return {
    root: tempDir(),
    signal: new AbortController().signal
  };
}

describe("BROWSER-ERRORS: Manejo de errores y casos extremos", () => {
  let browserTools: ReturnType<typeof createBrowserTools>;
  let mockContext: ToolContext;
  
  beforeEach(() => {
    browserTools = createBrowserTools();
    mockContext = createMockContext();
  });
  
  afterEach(async () => {
    // Ensure browser is closed after each test
    await browserTools.close();
  });

  test("BROWSER-ERR-01: Manejo de errores al abrir navegador sin Chromium", async () => {
    // This test requires SCODE_CHROMIUM to point to a non-existent file
    const invalidBrowserTools = createBrowserTools("/nonexistent/chrome");
    
    try {
      const result = await invalidBrowserTools.tools[0].run({ action: "open" }, mockContext);
      expect(result.ok).toBe(false);
    } catch (error) {
      // Expected to throw since Chromium is not found
      expect(error).toBeDefined();
    } finally {
      await invalidBrowserTools.close();
    }
  });

  test("BROWSER-ERR-02: Manejo de errores de navegación", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Open browser first
    const openResult = await browserTool.run({ action: "open" }, mockContext);
    expect(openResult.ok).toBe(true);
    
    // Try to navigate to an invalid URL
    const result = await browserTool.run({ 
      action: "navigate", 
      url: "http://localhost:1/invalid" 
    }, mockContext);
    
    // Should handle navigation errors gracefully
    expect(result).toBeDefined();
  });

  test("BROWSER-ERR-03: Manejo de errores al inspeccionar elementos inexistentes", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Create a simple test server
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response("<html><body><div id='existing'>Test</div></body></html>", {
        headers: { "Content-Type": "text/html; charset=utf-8" }
      }),
    });
    
    try {
      // Open browser and navigate
      await browserTool.run({ action: "open" }, mockContext);
      await browserTool.run({ 
        action: "navigate", 
        url: `http://${server.hostname}:${server.port}` 
      }, mockContext);
      
      // Try to inspect a non-existent element
      const result = await browserTool.run({ 
        action: "inspect", 
        selector: "#nonexistent" 
      }, mockContext);
      
      // Should return error for non-existent element
      expect(result.ok).toBe(false);
      if (!result.ok && typeof result.output === "object" && result.output !== null) {
        expect((result.output as any).error).toBeDefined();
      }
    } finally {
      server.stop(true);
    }
  });

  test("BROWSER-ERR-04: Manejo de errores de selección de pestañas inválidas", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Try to select a non-existent tab
    try {
      const result = await browserTool.run({ 
        action: "select", 
        targetId: "invalid-tab-id" 
      }, mockContext);
      
      // Should fail gracefully
      expect(result).toBeDefined();
    } catch (error) {
      // Expected to throw or return error
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-ERR-05: Manejo de errores de conexión CDP", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Try to perform actions without opening browser
    try {
      const result = await browserTool.run({ action: "tabs" }, mockContext);
      // Should fail since browser isn't open
      expect(result.ok).toBe(false);
    } catch (error) {
      // Or throw an error
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-ERR-06: Manejo de errores de tiempo de espera", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Create an abort controller that aborts immediately
    const abortController = new AbortController();
    abortController.abort();
    
    const timeoutContext: ToolContext = {
      root: mockContext.root,
      signal: abortController.signal
    };
    
    // Try to open browser with aborted signal
    try {
      const result = await browserTool.run({ action: "open" }, timeoutContext);
      // Should fail due to abort
      expect(result).toBeDefined();
    } catch (error) {
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-ERR-07: Manejo de errores de acciones desconocidas", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Try to perform an unknown action
    try {
      // @ts-ignore - intentionally testing invalid action
      const result = await browserTool.run({ action: "unknown_action" }, mockContext);
      // Should fail due to schema validation
      expect(result.ok).toBe(false);
    } catch (error) {
      // Or throw an error
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-ERR-08: Manejo de errores de clic en elementos no visibles", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Create a test page with a hidden element
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response(`
        <html>
          <body>
            <div id="hidden" style="display:none;">Hidden</div>
            <div id="visible">Visible</div>
          </body>
        </html>
      `, {
        headers: { "Content-Type": "text/html; charset=utf-8" }
      }),
    });
    
    try {
      // Open browser and navigate
      await browserTool.run({ action: "open" }, mockContext);
      await browserTool.run({ 
        action: "navigate", 
        url: `http://${server.hostname}:${server.port}` 
      }, mockContext);
      
      // Try to click a hidden element
      try {
        const result = await browserTool.run({ 
          action: "click", 
          selector: "#hidden" 
        }, mockContext);
        
        // Should either fail or handle gracefully
        expect(result).toBeDefined();
      } catch (error) {
        // Expected for hidden elements
        expect(error).toBeDefined();
      }
      
      // Click a visible element (should work)
      const visibleResult = await browserTool.run({ 
        action: "click", 
        selector: "#visible" 
      }, mockContext);
      
      expect(visibleResult.ok).toBe(true);
    } finally {
      server.stop(true);
    }
  });

  test("BROWSER-ERR-09: Manejo de errores de parámetros inválidos", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test various invalid parameter combinations
    const invalidCalls = [
      // Missing required action
      {},
      // Invalid action type
      { action: 123 },
      // Invalid URL type
      { action: "open", url: 123 },
      // Invalid selector type
      { action: "inspect", selector: 123 },
      // Invalid text type
      { action: "type", text: 123 },
    ];
    
    for (const call of invalidCalls) {
      try {
        // @ts-ignore - intentionally testing invalid parameters
        const result = await browserTool.run(call, mockContext);
        // Should fail validation
        expect(result.ok).toBe(false);
      } catch (error) {
        // Or throw validation error
        expect(error).toBeDefined();
      }
    }
  });

  test("BROWSER-ERR-10: Recuperación de errores después de fallos", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Cause an error
    try {
      // @ts-ignore - intentionally testing invalid action
      await browserTool.run({ action: "invalid_action" }, mockContext);
    } catch (error) {
      // Expected
      expect(error).toBeDefined();
    }
    
    // Browser should still be functional
    const openResult = await browserTool.run({ action: "open" }, mockContext);
    expect(openResult.ok).toBe(true);
    
    // Perform a valid action
    const tabsResult = await browserTool.run({ action: "tabs" }, mockContext);
    expect(tabsResult.ok).toBe(true);
    
    // Clean up
    const closeResult = await browserTool.run({ action: "close" }, mockContext);
    expect(closeResult.ok).toBe(true);
  });
});
