import { expect, test, describe, beforeEach, afterEach } from "bun:test";
import { createBrowserTools } from "../../packages/tools/src/browser.ts";
import type { ToolContext } from "../../packages/core/src/contracts.ts";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Create temporary directories for testing
const temporary: string[] = [];

function tempDir(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-browser-test-"));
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

describe("BROWSER-CDP: Implementación de Chrome DevTools Protocol", () => {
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

  test("BROWSER-CDP-01: Creación de herramientas de navegador", () => {
    const { tools } = browserTools;
    expect(tools).toHaveLength(1);
    
    const browserTool = tools[0];
    expect(browserTool).toBeDefined();
    expect(browserTool.name).toBe("browser");
    expect(browserTool.effect).toBe("network");
    expect(browserTool.description).toBeTruthy();
    expect(browserTool.schema).toBeDefined();
    expect(typeof browserTool.run).toBe("function");
  });

  test("BROWSER-CDP-02: Validación de acciones disponibles", () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    expect(browserTool.schema.properties).toBeDefined();
    expect(browserTool.schema.properties?.action).toBeDefined();
    
    const allowedActions = browserTool.schema.properties?.action.enum;
    expect(allowedActions).toContain("open");
    expect(allowedActions).toContain("close");
    expect(allowedActions).toContain("pause");
    expect(allowedActions).toContain("tabs");
    expect(allowedActions).toContain("select");
    expect(allowedActions).toContain("close_tab");
    expect(allowedActions).toContain("navigate");
    expect(allowedActions).toContain("inspect");
    expect(allowedActions).toContain("assert_text");
    expect(allowedActions).toContain("logs");
    expect(allowedActions).toContain("click");
    expect(allowedActions).toContain("type");
    expect(allowedActions).toContain("scroll");
    expect(allowedActions).toContain("screenshot");
  });

  test("BROWSER-CDP-03: Esquema de validación de parámetros", () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Check that schema has proper structure
    expect(browserTool.schema.type).toBe("object");
    expect(browserTool.schema.required).toContain("action");
    expect(browserTool.schema.additionalProperties).toBe(false);
    
    // Check parameter constraints
    const properties = browserTool.schema.properties;
    expect(properties?.url?.maxLength).toBe(2048);
    expect(properties?.targetId?.maxLength).toBe(128);
    expect(properties?.selector?.maxLength).toBe(1000);
    expect(properties?.text?.maxLength).toBe(4000);
    expect(properties?.path?.maxLength).toBe(1024);
  });

  test.skipIf(process.env.SCODE_ACCEPTANCE_BROWSER !== "1")("BROWSER-CDP-04: Conexión inicial con CDP", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // This test requires a real Chromium installation
    try {
      const result = await browserTool.run({ action: "open" }, mockContext);
      expect(result.ok).toBe(true);
      
      if (result.ok && typeof result.output === "object" && result.output !== null) {
        expect((result.output as any).targetId).toBeDefined();
        expect((result.output as any).url).toBe("about:blank");
        expect((result.output as any).headed).toBe(true);
      }
      
      // Close the browser
      const closeResult = await browserTool.run({ action: "close" }, mockContext);
      expect(closeResult.ok).toBe(true);
    } catch (error) {
      // Skip if Chromium is not available
      if ((error as Error).message.includes("Instala un navegador Chromium")) {
        console.log("Skipping CDP test: Chromium not available");
        return;
      }
      throw error;
    }
  }, 15000);

  test.skipIf(process.env.SCODE_ACCEPTANCE_BROWSER !== "1")("BROWSER-CDP-05: Navegación básica", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    try {
      // Create a simple test server
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: () => new Response("<html><body><h1>Test Page</h1></body></html>", {
          headers: { "Content-Type": "text/html; charset=utf-8" }
        }),
      });
      
      try {
        // Open browser
        const openResult = await browserTool.run({ action: "open" }, mockContext);
        expect(openResult.ok).toBe(true);
        
        // Navigate to test page
        const navigateResult = await browserTool.run({ 
          action: "navigate", 
          url: `http://${server.hostname}:${server.port}` 
        }, mockContext);
        
        expect(navigateResult.ok).toBe(true);
        if (navigateResult.ok && typeof navigateResult.output === "object" && navigateResult.output !== null) {
          expect((navigateResult.output as any).url).toBe(`http://${server.hostname}:${server.port}/`);
          expect((navigateResult.output as any).loaded).toBe(true);
        }
      } finally {
        server.stop(true);
      }
      
      // Close browser
      await browserTool.run({ action: "close" }, mockContext);
    } catch (error) {
      if ((error as Error).message.includes("Instala un navegador Chromium")) {
        console.log("Skipping CDP test: Chromium not available");
        return;
      }
      throw error;
    }
  }, 20000);

  test.skipIf(process.env.SCODE_ACCEPTANCE_BROWSER !== "1")("BROWSER-CDP-06: Gestión de pestañas", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    try {
      // Get initial tabs
      const tabsResult = await browserTool.run({ action: "tabs" }, mockContext);
      expect(tabsResult.ok).toBe(true);
      
      // Open a new tab
      const openResult = await browserTool.run({ action: "open" }, mockContext);
      expect(openResult.ok).toBe(true);
      
      // Check tabs again
      const tabsResult2 = await browserTool.run({ action: "tabs" }, mockContext);
      expect(tabsResult2.ok).toBe(true);
      
      // Close browser
      await browserTool.run({ action: "close" }, mockContext);
    } catch (error) {
      if ((error as Error).message.includes("Instala un navegador Chromium")) {
        console.log("Skipping CDP test: Chromium not available");
        return;
      }
      throw error;
    }
  }, 15000);

  test.skipIf(process.env.SCODE_ACCEPTANCE_BROWSER !== "1")("BROWSER-CDP-07: Inspección de elementos", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    try {
      // Create a test server
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: () => new Response('<html><head><title>Test</title></head><body><div id="test">Hello World</div></body></html>', {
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
        
        // Inspect element
        const inspectResult = await browserTool.run({ 
          action: "inspect", 
          selector: "#test" 
        }, mockContext);
        
        expect(inspectResult.ok).toBe(true);
        if (inspectResult.ok && typeof inspectResult.output === "object" && inspectResult.output !== null) {
          const output = inspectResult.output as any;
          expect(output.text).toBe("Hello World");
          expect(output.title).toBe("Test");
        }
      } finally {
        server.stop(true);
      }
      
      // Close browser
      await browserTool.run({ action: "close" }, mockContext);
    } catch (error) {
      if ((error as Error).message.includes("Instala un navegador Chromium")) {
        console.log("Skipping CDP test: Chromium not available");
        return;
      }
      throw error;
    }
  }, 20000);
});
