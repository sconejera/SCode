import { describe, test, expect, beforeEach } from "bun:test";
import { PermissionManager } from "../packages/core/src/permissions";
import type { PolicyConfig, Permission } from "../packages/core/src/permissions/types/index.ts";
import type { Tool, ToolCall } from "../packages/core/src/contracts";

describe("H3-POLICY-INTEGRATION-01: PermissionManager and PolicyEngine Integration", () => {
  let permissionManager: PermissionManager;
  let defaultConfig: PolicyConfig;

  beforeEach(() => {
    // Create default policy configuration matching H3 specifications
    defaultConfig = {
      defaultPermission: 'prompt',
      workspaceScope: {
        allowedPaths: ['${workspace}/**'],
        blockedPaths: ['${workspace}/node_modules/**', '${workspace}/.git/**']
      },
      terminalTools: {
        terminal_create: 'allow',
        terminal_write: 'allow',
        terminal_read: 'allow',
        terminal_resize: 'allow',
        terminal_destroy: 'allow'
      },
      gitTools: {
        git_clone: 'allow',
        git_commit: 'allow',
        git_push: 'allow',
        git_pull: 'allow',
        git_checkout: 'allow',
        git_branch: 'allow',
        git_status: 'allow',
        git_log: 'allow',
        git_diff: 'allow',
        git_add: 'allow',
        git_reset: 'allow'
      },
      webSearchTools: {
        web_search: 'allow',
        web_scrape: 'allow'
      },
      filesystemTools: {
        read_file: 'allow',
        write_file: 'allow',
        delete_file: 'prompt',
        list_files: 'allow',
        create_directory: 'allow',
        delete_directory: 'prompt',
        move_file: 'allow',
        copy_file: 'allow',
        file_info: 'allow'
      },
      browserTools: {
        browser_open: 'allow',
        browser_navigate: 'allow',
        browser_click: 'allow',
        browser_input: 'allow',
        browser_extract: 'allow',
        browser_screenshot: 'allow',
        browser_close: 'allow'
      },
      securityRules: {
        restrictToFileSystem: true,
        restrictedCommands: ['rm -rf /', 'format', 'dd'],
        restrictOutboundNetwork: false,
        allowLocalhost: true
      },
      rules: []
    };

    permissionManager = new PermissionManager(defaultConfig);
  });

  test("should correctly integrate PermissionManager with PolicyEngine configuration", () => {
    // Verify policy configuration integration
    const config = permissionManager.getPolicyConfig();
    expect(config).toBeDefined();
    expect(config.defaultPermission).toBe('prompt');
    
    // Verify rules are generated from policy
    const rules = permissionManager.getRules();
    expect(rules.length).toBeGreaterThan(0);
    
    // Check that some rules are generated from tool categories
    const terminalRule = rules.find(r => r.pattern === 'terminal_terminal_create');
    expect(terminalRule).toBeDefined();
    expect(terminalRule?.effect).toBe('allow');
  });

  test("should respect updated policy configuration", () => {
    // Update policy to deny terminal creation
    const updatedConfig: PolicyConfig = {
      ...defaultConfig,
      terminalTools: {
        ...defaultConfig.terminalTools,
        terminal_create: 'deny'
      }
    };

    permissionManager.updatePolicyConfig(updatedConfig);
    
    // Verify the change was applied to the config
    const config = permissionManager.getPolicyConfig();
    expect(config.terminalTools.terminal_create).toBe('deny');
  });

  test("should apply default permission for undefined tools", () => {
    // Create a tool that doesn't match any defined pattern
    const undefinedTool: Tool = {
      name: "undefined_tool",
      description: "A tool not defined in policy",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const undefinedCall: ToolCall = {
      id: "test-1",
      name: "undefined_tool",
      args: {}
    };

    // Should fall back to default permission
    const result = permissionManager.checkPermission(undefinedTool, undefinedCall);
    expect(result).toBe('prompt'); // Default is 'prompt'
  });
});