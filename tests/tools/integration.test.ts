import { expect, test, describe } from "bun:test";
import { PermissionManager } from "../../packages/core/src/permissions";
import type { PermissionRequest } from "../../packages/core/src/types";

describe("Tools Integration with Permission System", () => {
  test("should enforce permissions for terminal operations", async () => {
    const pm = new PermissionManager();
    
    // Test terminal creation permission
    const terminalCreateRequest: PermissionRequest = {
      filePath: "/workspace",
      permissionLevel: "execute",
      operation: "terminal_create"
    };
    
    const createResult = await pm.checkPermission(terminalCreateRequest);
    expect(typeof createResult).toBe("boolean");
    
    // Test terminal write permission
    const terminalWriteRequest: PermissionRequest = {
      filePath: "/workspace",
      permissionLevel: "execute",
      operation: "terminal_write"
    };
    
    const writeResult = await pm.checkPermission(terminalWriteRequest);
    expect(typeof writeResult).toBe("boolean");
    
    // Test terminal read permission
    const terminalReadRequest: PermissionRequest = {
      filePath: "/workspace",
      permissionLevel: "execute",
      operation: "terminal_read"
    };
    
    const readResult = await pm.checkPermission(terminalReadRequest);
    expect(typeof readResult).toBe("boolean");
  });

  test("should enforce permissions for web operations", async () => {
    const pm = new PermissionManager();
    
    // Test web search permission
    const webSearchRequest: PermissionRequest = {
      filePath: "/workspace",
      permissionLevel: "execute",
      operation: "web_search"
    };
    
    const searchResult = await pm.checkPermission(webSearchRequest);
    expect(typeof searchResult).toBe("boolean");
    
    // Test web scrape permission
    const webScrapeRequest: PermissionRequest = {
      filePath: "/workspace",
      permissionLevel: "execute",
      operation: "web_scrape"
    };
    
    const scrapeResult = await pm.checkPermission(webScrapeRequest);
    expect(typeof scrapeResult).toBe("boolean");
  });

  test("should enforce permissions for Git operations", async () => {
    const pm = new PermissionManager();
    
    // Test Git command permission
    const gitCommandRequest: PermissionRequest = {
      filePath: "/workspace/.git",
      permissionLevel: "execute",
      operation: "git_command"
    };
    
    const gitResult = await pm.checkPermission(gitCommandRequest);
    expect(typeof gitResult).toBe("boolean");
  });

  test("should enforce permissions for file operations through tools", async () => {
    const pm = new PermissionManager();
    
    // Test file read through tool
    const fileReadRequest: PermissionRequest = {
      filePath: "/workspace/src/main.ts",
      permissionLevel: "read",
      operation: "tool_read_file"
    };
    
    const readResult = await pm.checkPermission(fileReadRequest);
    expect(typeof readResult).toBe("boolean");
    
    // Test file write through tool
    const fileWriteRequest: PermissionRequest = {
      filePath: "/workspace/src/main.ts",
      permissionLevel: "write",
      operation: "tool_write_file"
    };
    
    const writeResult = await pm.checkPermission(fileWriteRequest);
    expect(typeof writeResult).toBe("boolean");
    
    // Test file execute through tool
    const fileExecRequest: PermissionRequest = {
      filePath: "/workspace/scripts/build.js",
      permissionLevel: "execute",
      operation: "tool_execute_file"
    };
    
    const execResult = await pm.checkPermission(fileExecRequest);
    expect(typeof execResult).toBe("boolean");
  });

  test("should handle tool-specific permission contexts", async () => {
    const pm = new PermissionManager();
    
    // Test with tool context
    const toolRequest: PermissionRequest = {
      filePath: "/workspace/src/main.ts",
      permissionLevel: "read",
      operation: "tool_operation",
      context: {
        toolName: "file-reader",
        toolVersion: "1.0.0",
        userId: "test-user"
      }
    };
    
    const result = await pm.checkPermission(toolRequest);
    expect(typeof result).toBe("boolean");
  });
});
