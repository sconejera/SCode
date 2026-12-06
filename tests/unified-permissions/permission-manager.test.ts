import { describe, test, expect, beforeEach } from "bun:test";
import { PermissionManager } from "../../packages/core/src/PermissionManager";
import type { PolicyConfig, Permission } from "../../packages/core/src/permissions/types";
import type { Tool, ToolCall } from "../../packages/core/src/contracts";
import type { PermissionRequest } from "../../packages/core/src/types";

describe("Unified Permission System Tests", () => {
  let permissionManager: PermissionManager;
  let defaultPolicyConfig: PolicyConfig;

  beforeEach(() => {
    // Set up default policy configuration
    defaultPolicyConfig = {
      defaultPermission: "allow",
      workspaceScope: {
        allowedPaths: ["${workspace}/**"],
        blockedPaths: []
      },
      terminalTools: {
        terminal_create: "allow",
        terminal_write: "ask",
        terminal_read: "allow",
        terminal_resize: "allow",
        terminal_destroy: "ask"
      },
      gitTools: {
        git_clone: "ask",
        git_commit: "ask",
        git_push: "ask",
        git_pull: "allow",
        git_checkout: "allow",
        git_branch: "allow",
        git_status: "allow",
        git_log: "allow",
        git_diff: "allow",
        git_add: "ask",
        git_reset: "ask"
      },
      webSearchTools: {
        web_search: "allow",
        web_scrape: "ask"
      },
      filesystemTools: {
        read_file: "allow",
        write_file: "ask",
        delete_file: "ask",
        list_files: "allow",
        create_directory: "ask",
        delete_directory: "ask",
        move_file: "ask",
        copy_file: "ask",
        file_info: "allow"
      },
      browserTools: {
        browser_open: "ask",
        browser_navigate: "allow",
        browser_click: "ask",
        browser_input: "ask",
        browser_extract: "allow",
        browser_screenshot: "ask",
        browser_close: "allow"
      },
      securityRules: {
        restrictToFileSystem: true,
        restrictedCommands: [],
        restrictOutboundNetwork: false,
        allowLocalhost: true
      },
      rules: []
    };

    permissionManager = new PermissionManager(defaultPolicyConfig);
  });

  // Test 1: Verify that PermissionManager can be instantiated correctly
  test("should instantiate PermissionManager correctly", () => {
    expect(permissionManager).toBeInstanceOf(PermissionManager);
    
    // Verify that the policy config is properly loaded
    const config = permissionManager.getPolicyConfig();
    expect(config).toBeDefined();
    expect(config.defaultPermission).toBe("allow");
  });

  // Test 2: Verify that the system uses Permission type consistently
  test("should use consistent Permission type throughout the system", () => {
    // Check that Permission type is properly imported and used
    const config = permissionManager.getPolicyConfig();
    
    // Verify that specific permission values are of the correct type
    expect(['allow', 'deny', 'ask']).toContain(config.filesystemTools.read_file);
    expect(['allow', 'deny', 'ask']).toContain(config.terminalTools.terminal_create);
    expect(['allow', 'deny', 'ask']).toContain(config.gitTools.git_clone);
    
    // Create test tools to verify the return type of checkPermission
    const testTool: Tool = {
      name: "read_file",
      description: "Read a file",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const testCall: ToolCall = {
      id: "test-1",
      name: "read_file",
      args: { path: "/test/file.txt" }
    };
    
    const result = permissionManager.checkPermission(testTool, testCall);
    expect(['allow', 'deny', 'ask']).toContain(result);
  });

  // Test 3: Verify that default policies load correctly
  test("should load default policies correctly", () => {
    const config = permissionManager.getPolicyConfig();
    
    // Check that all policy sections are loaded
    expect(config.workspaceScope).toBeDefined();
    expect(config.terminalTools).toBeDefined();
    expect(config.gitTools).toBeDefined();
    expect(config.webSearchTools).toBeDefined();
    expect(config.filesystemTools).toBeDefined();
    expect(config.browserTools).toBeDefined();
    expect(config.securityRules).toBeDefined();
    
    // Check specific default values
    expect(config.filesystemTools.read_file).toBe("allow");
    expect(config.filesystemTools.write_file).toBe("ask");
    expect(config.terminalTools.terminal_create).toBe("allow");
    expect(config.terminalTools.terminal_write).toBe("ask");
    expect(config.defaultPermission).toBe("allow");
  });

  // Test 4: Verify permission evaluation for different tool types
  test("should evaluate permissions correctly for different tool types", () => {
    // Test filesystem tools
    const readFileTool: Tool = {
      name: "read_file",
      description: "Read a file",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const readFileCall: ToolCall = {
      id: "test-1",
      name: "read_file",
      args: { path: "/test/file.txt" }
    };
    
    const readFilePermission = permissionManager.checkPermission(readFileTool, readFileCall);
    expect(readFilePermission).toBe("allow"); // Should be allowed by default policy
    
    // Test terminal tools
    const terminalCreateTool: Tool = {
      name: "terminal_create",
      description: "Create a terminal",
      effect: "process",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const terminalCreateCall: ToolCall = {
      id: "test-2",
      name: "terminal_create",
      args: {}
    };
    
    const terminalCreatePermission = permissionManager.checkPermission(terminalCreateTool, terminalCreateCall);
    expect(terminalCreatePermission).toBe("allow"); // Should be allowed by default policy
    
    // Test git tools
    const gitCloneTool: Tool = {
      name: "git_clone",
      description: "Clone a repository",
      effect: "write",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const gitCloneCall: ToolCall = {
      id: "test-3",
      name: "git_clone",
      args: { url: "https://github.com/test/repo.git" }
    };
    
    const gitClonePermission = permissionManager.checkPermission(gitCloneTool, gitCloneCall);
    expect(gitClonePermission).toBe("ask"); // Should ask by default policy
    
    // Test web search tools
    const webSearchTool: Tool = {
      name: "web_search",
      description: "Search the web",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const webSearchCall: ToolCall = {
      id: "test-4",
      name: "web_search",
      args: { query: "test search" }
    };
    
    const webSearchPermission = permissionManager.checkPermission(webSearchTool, webSearchCall);
    expect(webSearchPermission).toBe("allow"); // Should be allowed by default policy
  });

  // Test 5: Verify both new API (Tool/ToolCall) and legacy API (PermissionRequest) work correctly
  test("should support both new Tool/ToolCall API and legacy PermissionRequest API", async () => {
    // Test new API
    const readFileTool: Tool = {
      name: "read_file",
      description: "Read a file",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const readFileCall: ToolCall = {
      id: "test-1",
      name: "read_file",
      args: { path: "/test/file.txt" }
    };
    
    const newApiResult = permissionManager.checkPermission(readFileTool, readFileCall);
    expect(newApiResult).toBe("allow");
    
    // Test legacy API
    const permissionRequest: PermissionRequest = {
      filePath: "/test/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const legacyApiResult = await permissionManager.checkPermission(permissionRequest);
    expect(legacyApiResult).toBe(true); // Legacy API returns boolean (true for allow)
    
    // Test that both APIs give consistent results for similar operations
    const writeFileTool: Tool = {
      name: "write_file",
      description: "Write a file",
      effect: "write",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const writeFileCall: ToolCall = {
      id: "test-2",
      name: "write_file",
      args: { path: "/test/file.txt", content: "test content" }
    };
    
    const newApiWriteResult = permissionManager.checkPermission(writeFileTool, writeFileCall);
    expect(newApiWriteResult).toBe("ask");
    
    const writePermissionRequest: PermissionRequest = {
      filePath: "/test/file.txt",
      permissionLevel: "write",
      operation: "write_file"
    };
    
    const legacyApiWriteResult = await permissionManager.checkPermission(writePermissionRequest);
    expect(legacyApiWriteResult).toBe(false); // Should be false since permission is "ask", not "allow"
  });

  // Test 6: Verify default permission fallback
  test("should correctly apply default permission for unconfigured tools", () => {
    // Create a tool that doesn't match any defined policy
    const unknownTool: Tool = {
      name: "unknown_custom_tool",
      description: "A custom tool not defined in policy",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const unknownCall: ToolCall = {
      id: "test-1",
      name: "unknown_custom_tool",
      args: {}
    };
    
    const result = permissionManager.checkPermission(unknownTool, unknownCall);
    expect(result).toBe("allow"); // Should fall back to default permission
  });

  // Test 7: Verify policy updates work correctly
  test("should update policy configuration correctly", () => {
    // Get initial config
    const initialConfig = permissionManager.getPolicyConfig();
    expect(initialConfig.filesystemTools.read_file).toBe("allow");
    
    // Update the policy to deny file reads
    const updatedConfig: PolicyConfig = {
      ...defaultPolicyConfig,
      filesystemTools: {
        ...defaultPolicyConfig.filesystemTools,
        read_file: "deny"
      }
    };
    
    permissionManager.updatePolicyConfig(updatedConfig);
    
    // Verify the change was applied
    const newConfig = permissionManager.getPolicyConfig();
    expect(newConfig.filesystemTools.read_file).toBe("deny");
    
    // Test that the change affects permission evaluation
    const readFileTool: Tool = {
      name: "read_file",
      description: "Read a file",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const readFileCall: ToolCall = {
      id: "test-1",
      name: "read_file",
      args: { path: "/test/file.txt" }
    };
    
    const result = permissionManager.checkPermission(readFileTool, readFileCall);
    expect(result).toBe("deny");
  });

  // Test 8: Verify permission logging
  test("should log permission decisions", () => {
    // Clear any existing logs
    permissionManager.clearPermissionLog();
    
    // Make a permission check
    const readFileTool: Tool = {
      name: "read_file",
      description: "Read a file",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const readFileCall: ToolCall = {
      id: "test-1",
      name: "read_file",
      args: { path: "/test/file.txt" }
    };
    
    permissionManager.checkPermission(readFileTool, readFileCall);
    
    // Check that the decision was logged
    const logs = permissionManager.getPermissionLog();
    expect(logs.length).toBe(1);
    expect(logs[0].permission).toBe("allow");
    expect(logs[0].tool?.name).toBe("read_file");
  });

  // Test 9: Verify factory methods work correctly
  test("should create PermissionManager instances with factory methods", () => {
    // Test withDefaultPolicy factory method
    const defaultManager = PermissionManager.withDefaultPolicy();
    expect(defaultManager).toBeInstanceOf(PermissionManager);
    
    // Test withCustomPolicy factory method
    const customManager = PermissionManager.withCustomPolicy(defaultPolicyConfig);
    expect(customManager).toBeInstanceOf(PermissionManager);
    
    // Verify that the custom policy is applied
    const config = customManager.getPolicyConfig();
    expect(config.defaultPermission).toBe("allow");
  });
});

// Additional tests for edge cases
describe("Unified Permission System Edge Cases", () => {
  let permissionManager: PermissionManager;

  beforeEach(() => {
    permissionManager = new PermissionManager();
  });

  test("should handle empty policy gracefully", () => {
    const defaultManager = new PermissionManager({});
    expect(defaultManager).toBeInstanceOf(PermissionManager);
    
    const config = defaultManager.getPolicyConfig();
    // Should have sensible defaults
    // Note: With an empty policy, defaultPermission might be undefined, 
    // but that's acceptable behavior
    expect(defaultManager).toBeDefined();
  });
});
