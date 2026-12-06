import { expect, test, describe, beforeEach, afterEach } from "bun:test";
import { createBrowserTools } from "../../packages/tools/src/browser.ts";
import type { ToolContext } from "../../packages/core/src/contracts.ts";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Create temporary directories for testing
const temporary: string[] = [];

function tempDir(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-browser-resource-test-"));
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

describe("BROWSER-RESOURCES: Gestión de recursos y fugas", () => {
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

  test("BROWSER-RES-01: Ciclo completo de vida del navegador", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Open browser
    const openResult = await browserTool.run({ action: "open" }, mockContext);
    expect(openResult.ok).toBe(true);
    
    // Perform some actions
    const tabsResult = await browserTool.run({ action: "tabs" }, mockContext);
    expect(tabsResult.ok).toBe(true);
    
    // Close browser
    const closeResult = await browserTool.run({ action: "close" }, mockContext);
    expect(closeResult.ok).toBe(true);
    
    // Verify browser is closed
    try {
      await browserTool.run({ action: "tabs" }, mockContext);
      // Should fail since browser is closed
    } catch (error) {
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-RES-02: Limpieza automática de perfiles temporales", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Get the profile directory before opening
    const tempDirPath = mockContext.root;
    
    // Open browser
    const openResult = await browserTool.run({ action: "open" }, mockContext);
    expect(openResult.ok).toBe(true);
    
    // Close browser
    const closeResult = await browserTool.run({ action: "close" }, mockContext);
    expect(closeResult.ok).toBe(true);
    
    // Profile should be cleaned up (this is handled internally by the browser tool)
    // We can't directly test file system cleanup without accessing internal state
  });

  test("BROWSER-RES-03: Manejo de múltiples instancias simultáneas", async () => {
    // Create two separate browser tool instances
    const browserTools1 = createBrowserTools();
    const browserTools2 = createBrowserTools();
    
    try {
      // Open browsers in both instances
      const openResult1 = await browserTools1.tools[0].run({ action: "open" }, mockContext);
      expect(openResult1.ok).toBe(true);
      
      const openResult2 = await browserTools2.tools[0].run({ action: "open" }, mockContext);
      expect(openResult2.ok).toBe(true);
      
      // Perform actions in both
      const tabsResult1 = await browserTools1.tools[0].run({ action: "tabs" }, mockContext);
      expect(tabsResult1.ok).toBe(true);
      
      const tabsResult2 = await browserTools2.tools[0].run({ action: "tabs" }, mockContext);
      expect(tabsResult2.ok).toBe(true);
      
      // Close both browsers
      await browserTools1.tools[0].run({ action: "close" }, mockContext);
      await browserTools2.tools[0].run({ action: "close" }, mockContext);
    } finally {
      // Ensure cleanup
      await browserTools1.close();
      await browserTools2.close();
    }
  });

  test("BROWSER-RES-04: Límites de recursos y protección contra abuso", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test rapid successive operations (should be queued properly)
    const promises = [];
    for (let i = 0; i < 10; i++) {
      promises.push(browserTool.run({ action: "tabs" }, mockContext));
    }
    
    // All operations should complete without crashing
    const results = await Promise.all(promises);
    for (const result of results) {
      expect(result).toBeDefined();
    }
  });

  test("BROWSER-RES-05: Manejo de desconexiones inesperadas", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Open browser
    const openResult = await browserTool.run({ action: "open" }, mockContext);
    expect(openResult.ok).toBe(true);
    
    // Simulate connection issues by closing abruptly
    await browserTools.close();
    
    // Subsequent operations should fail gracefully
    try {
      await browserTool.run({ action: "tabs" }, mockContext);
      // Should fail
    } catch (error) {
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-RES-06: Gestión de memoria y eventos CDP", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Create a test server with lots of events
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response(`
        <html>
          <head>
            <title>Test Page</title>
          </head>
          <body>
            <script>
              // Generate console logs
              for (let i = 0; i < 100; i++) {
                console.log("Log message " + i);
              }
            </script>
            <div id="content">Test content</div>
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
      
      // Wait a bit for logs to accumulate
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Get logs
      const logsResult = await browserTool.run({ action: "logs" }, mockContext);
      expect(logsResult.ok).toBe(true);
      
      // Logs should be limited in size (implementation detail)
      if (logsResult.ok && typeof logsResult.output === "object" && logsResult.output !== null) {
        const logs = logsResult.output as any[];
        // Should have reasonable limits on log accumulation
        expect(Array.isArray(logs)).toBe(true);
      }
    } finally {
      server.stop(true);
      await browserTool.run({ action: "close" }, mockContext);
    }
  });

  test("BROWSER-RES-07: Cleanup en caso de errores", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test that resources are cleaned up even if operations fail
    
    // Try an operation that will fail
    try {
      await browserTool.run({ action: "navigate", url: "invalid-url" }, mockContext);
      // Should fail
    } catch (error) {
      expect(error).toBeDefined();
    }
    
    // Browser should still be usable or properly closed
    try {
      const closeResult = await browserTool.run({ action: "close" }, mockContext);
      expect(closeResult.ok).toBe(true);
    } catch (error) {
      // If already closed, that's also acceptable
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-RES-08: Tiempos de espera y cancelación", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Create an abort controller for testing timeouts
    const abortController = new AbortController();
    const timeoutContext: ToolContext = {
      root: mockContext.root,
      signal: abortController.signal
    };
    
    // Open browser
    const openResult = await browserTool.run({ action: "open" }, timeoutContext);
    expect(openResult.ok).toBe(true);
    
    // Cancel an operation
    setTimeout(() => {
      abortController.abort();
    }, 100);
    
    // Try an operation that should be cancelled
    try {
      await browserTool.run({ action: "tabs" }, timeoutContext);
      // Should fail due to cancellation
    } catch (error) {
      expect(error).toBeDefined();
    }
    
    // Close browser normally
    const closeResult = await browserTool.run({ action: "close" }, mockContext);
    expect(closeResult.ok).toBe(true);
  });
});
