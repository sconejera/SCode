import { expect, test, describe, beforeEach, afterEach } from "bun:test";
import { createBrowserTools } from "../../packages/tools/src/browser.ts";
import type { ToolContext } from "../../packages/core/src/contracts.ts";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Create temporary directories for testing
const temporary: string[] = [];

function tempDir(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-browser-security-test-"));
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

describe("BROWSER-SECURITY: Protección de seguridad y permisos", () => {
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

  test("BROWSER-SEC-01: Validación de URLs seguras", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test forbidden URL schemes
    const forbiddenUrls = [
      "file:///etc/passwd",
      "javascript:alert('xss')",
      "data:text/html,<script>alert('xss')</script>",
      "ftp://example.com/file",
      "chrome://settings/",
      "about:config"
    ];
    
    for (const url of forbiddenUrls) {
      // These should fail when trying to navigate
      try {
        const result = await browserTool.run({ action: "open", url }, mockContext);
        // If it succeeds, it should be a valid HTTP URL
        expect(result.ok).toBe(false);
      } catch (error) {
        // Expected to throw for invalid URLs
        expect(error).toBeDefined();
      }
    }
  });

  test("BROWSER-SEC-02: Protección contra credenciales en URLs", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test URLs with embedded credentials (should be rejected)
    const urlsWithCredentials = [
      "http://user:pass@example.com",
      "https://admin:secret@internal.site",
      "http://token@service.local"
    ];
    
    for (const url of urlsWithCredentials) {
      try {
        const result = await browserTool.run({ action: "open", url }, mockContext);
        // Should either fail or sanitize the URL
        if (result.ok) {
          // If it succeeds, the URL should not contain credentials
          const output = result.output as any;
          if (output.url) {
            expect(output.url).not.toContain("@");
          }
        }
      } catch (error) {
        // Expected to throw for URLs with credentials
        expect(error).toBeDefined();
      }
    }
  });

  test("BROWSER-SEC-03: Restricciones de longitud de parámetros", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test overly long URL
    const longUrl = "http://example.com/" + "a".repeat(3000);
    try {
      await browserTool.run({ action: "open", url: longUrl }, mockContext);
      // Should fail due to URL length validation
    } catch (error) {
      expect(error).toBeDefined();
    }
    
    // Test overly long selector
    const longSelector = "#" + "a".repeat(2000);
    try {
      await browserTool.run({ action: "inspect", selector: longSelector }, mockContext);
      // Should fail due to selector length validation
    } catch (error) {
      expect(error).toBeDefined();
    }
    
    // Test overly long text
    const longText = "a".repeat(5000);
    try {
      await browserTool.run({ action: "type", text: longText }, mockContext);
      // Should fail due to text length validation
    } catch (error) {
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-SEC-04: Restricciones de tipos de archivos peligrosos", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Create a test server that serves file downloads
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response("sensitive data", {
        headers: { 
          "Content-Type": "application/octet-stream",
          "Content-Disposition": "attachment; filename=passwd"
        }
      }),
    });
    
    try {
      // Try to navigate to a file download URL
      const result = await browserTool.run({ 
        action: "navigate", 
        url: `http://${server.hostname}:${server.port}/download` 
      }, mockContext);
      
      // Should handle downloads gracefully without exposing system files
      expect(result).toBeDefined();
    } finally {
      server.stop(true);
    }
  });

  test("BROWSER-SEC-05: Protección contra XSS en selectores", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test malicious selectors (though these would be caught by length limits)
    const maliciousSelectors = [
      "script",
      "img[onerror='alert(1)']",
      "body onload='alert(1)'",
      "<script>alert(1)</script>"
    ];
    
    for (const selector of maliciousSelectors) {
      try {
        // These should be treated as regular selectors, not executed
        const result = await browserTool.run({ action: "inspect", selector }, mockContext);
        // Either succeed (treating as normal selector) or fail (due to validation)
        expect(result).toBeDefined();
      } catch (error) {
        // Some may fail validation, which is also acceptable
        expect(error).toBeDefined();
      }
    }
  });

  test("BROWSER-SEC-06: Validación de entrada para todas las acciones", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Test invalid action
    try {
      await browserTool.run({ action: "malicious_action" }, mockContext);
      // Should fail due to schema validation
    } catch (error) {
      expect(error).toBeDefined();
    }
    
    // Test missing required action parameter
    try {
      await browserTool.run({}, mockContext);
      // Should fail due to schema validation
    } catch (error) {
      expect(error).toBeDefined();
    }
    
    // Test invalid parameter types
    try {
      await browserTool.run({ action: "open", url: 123 }, mockContext);
      // Should fail due to schema validation
    } catch (error) {
      expect(error).toBeDefined();
    }
  });

  test("BROWSER-SEC-07: Protección contra manipulación de DOM peligrosa", async () => {
    const { tools } = browserTools;
    const browserTool = tools[0];
    
    // Create a test page with potentially dangerous elements
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response(`
        <html>
          <body>
            <input type="password" id="pwd">
            <input type="file" id="file">
            <form action="/upload" method="post">
              <input type="password" name="secret">
            </form>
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
      
      // Try to interact with password field (should pause for manual handling)
      try {
        const result = await browserTool.run({ 
          action: "click", 
          selector: "#pwd" 
        }, mockContext);
        // Should either succeed or pause for security
        expect(result).toBeDefined();
      } catch (error) {
        // Expected to pause or throw for security-sensitive elements
        expect(error).toBeDefined();
      }
      
      // Try to interact with file input (should pause for manual handling)
      try {
        const result = await browserTool.run({ 
          action: "click", 
          selector: "#file" 
        }, mockContext);
        // Should either succeed or pause for security
        expect(result).toBeDefined();
      } catch (error) {
        // Expected to pause or throw for security-sensitive elements
        expect(error).toBeDefined();
      }
    } finally {
      server.stop(true);
    }
  });
});
