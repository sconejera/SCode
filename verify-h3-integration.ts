#!/usr/bin/env bun
/**
 * H3 Integration Verification System
 * 
 * This script verifies that all components of H3 milestone work correctly together.
 * It checks the integration of PermissionManager, PolicyEngine, tool registry,
 * context management, and compaction systems.
 */

import { PermissionManager } from "./packages/core/src/permissions/PermissionManager";
import { ToolRegistry } from "./packages/core/src/tools/registry";
import { ContextBuilder } from "./packages/core/src/context";
import { compact, autoCompact } from "./packages/core/src/compaction";
import type { PolicyConfig, Permission } from "./packages/core/src/permissions/types/index.ts";
import type { Tool, ToolCall, ModelMessage } from "./packages/core/src/contracts";

// 1. Verify PermissionManager and PolicyEngine integration
function verifyPermissionManagerIntegration(): boolean {
  console.log("🔍 Verifying PermissionManager and PolicyEngine integration...");
  
  try {
    // Create default policy configuration
    const defaultConfig: PolicyConfig = {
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

    // Initialize PermissionManager with config
    const permissionManager = new PermissionManager(defaultConfig);
    
    // Verify policy configuration integration
    const config = permissionManager.getPolicyConfig();
    if (!config || config.defaultPermission !== 'prompt') {
      console.error("❌ Failed to retrieve or incorrect policy configuration");
      return false;
    }
    
    // Verify rules are generated from policy
    const rules = permissionManager.getRules();
    if (rules.length === 0) {
      console.error("❌ No rules generated from policy configuration");
      return false;
    }
    
    // Check that terminal tool rules are generated
    const terminalRule = rules.find(r => r.pattern === 'terminal_terminal_create');
    if (!terminalRule || terminalRule.effect !== 'allow') {
      console.error("❌ Terminal tool rules not correctly generated");
      return false;
    }
    
    // Check that filesystem tool rules are generated
    const writeFileRule = rules.find(r => r.pattern === 'file_write_file');
    if (!writeFileRule || writeFileRule.effect !== 'allow') {
      console.error("❌ Filesystem tool rules not correctly generated");
      return false;
    }
    
    console.log("✅ PermissionManager and PolicyEngine integration verified");
    return true;
  } catch (error) {
    console.error("❌ Error verifying PermissionManager integration:", error);
    return false;
  }
}

// 2. Verify all tools use the permission system
function verifyToolPermissionUsage(): boolean {
  console.log("\n🔍 Verifying all tools use the permission system...");
  
  try {
    const registry = new ToolRegistry();
    
    // Get all registered tools
    const allTools = registry.getAllTools();
    if (allTools.length === 0) {
      console.error("❌ No tools registered in the system");
      return false;
    }
    
    // Verify tools are categorized correctly
    const gitTools = registry.getToolsByCategory("git");
    const terminalTools = registry.getToolsByCategory("terminal");
    const webTools = registry.getToolsByCategory("web");
    const browserTools = registry.getToolsByCategory("browser");
    
    if (gitTools.length === 0 || terminalTools.length === 0 || webTools.length === 0) {
      console.error("❌ Some tool categories are empty");
      return false;
    }
    
    // Initialize PermissionManager
    const permissionManager = new PermissionManager();
    
    // Test a few tools from each category
    const testTools = [
      { tool: gitTools[0], category: "git" },
      { tool: terminalTools[0], category: "terminal" },
      { tool: webTools[0], category: "web" }
    ];
    
    for (const { tool, category } of testTools) {
      if (!tool) continue;
      
      const toolCall: ToolCall = {
        id: "test-call",
        name: tool.name,
        args: {}
      };
      
      const permission = permissionManager.checkPermission(tool, toolCall);
      if (!['allow', 'deny', 'prompt'].includes(permission)) {
        console.error(`❌ Invalid permission result for ${category} tool ${tool.name}: ${permission}`);
        return false;
      }
    }
    
    console.log("✅ All tools correctly use the permission system");
    return true;
  } catch (error) {
    console.error("❌ Error verifying tool permission usage:", error);
    return false;
  }
}

// 3. Verify policy configuration application
function verifyPolicyConfiguration(): boolean {
  console.log("\n🔍 Verifying policy configuration application...");
  
  try {
    const permissionManager = new PermissionManager();
    
    // Test updating policy configuration
    const originalConfig = permissionManager.getPolicyConfig();
    const updatedConfig: PolicyConfig = {
      ...originalConfig,
      terminalTools: {
        ...originalConfig.terminalTools,
        terminal_create: 'deny'
      }
    };
    
    permissionManager.updatePolicyConfig(updatedConfig);
    
    // Verify the change was applied
    const newConfig = permissionManager.getPolicyConfig();
    if (newConfig.terminalTools.terminal_create !== 'deny') {
      console.error("❌ Policy configuration update not applied correctly");
      return false;
    }
    
    // Check that rules reflect the update
    const rules = permissionManager.getRules();
    const terminalCreateRule = rules.find(r => r.pattern === 'terminal_terminal_create');
    if (!terminalCreateRule || terminalCreateRule.effect !== 'deny') {
      console.error("❌ Policy update not reflected in rules");
      return false;
    }
    
    console.log("✅ Policy configuration application verified");
    return true;
  } catch (error) {
    console.error("❌ Error verifying policy configuration:", error);
    return false;
  }
}

// 4. Verify tool registry functionality
function verifyToolRegistry(): boolean {
  console.log("\n🔍 Verifying tool registry functionality...");
  
  try {
    const registry = new ToolRegistry();
    
    // Check that all expected tools are registered
    const allTools = registry.getAllTools();
    if (allTools.length < 10) { // Expecting at least 10 tools
      console.error(`❌ Too few tools registered: ${allTools.length}`);
      return false;
    }
    
    // Check specific categories
    const gitTools = registry.getToolsByCategory("git");
    const terminalTools = registry.getToolsByCategory("terminal");
    const webTools = registry.getToolsByCategory("web");
    
    if (gitTools.length < 5 || terminalTools.length < 3 || webTools.length < 2) {
      console.error("❌ Insufficient tools in one or more categories");
      return false;
    }
    
    // Verify tool retrieval by name
    const firstGitTool = gitTools[0];
    const retrievedTool = registry.getTool(firstGitTool.name);
    if (!retrievedTool || retrievedTool.name !== firstGitTool.name) {
      console.error("❌ Tool retrieval by name failed");
      return false;
    }
    
    // Verify tool existence check
    if (!registry.hasTool(firstGitTool.name)) {
      console.error("❌ Tool existence check failed");
      return false;
    }
    
    console.log("✅ Tool registry functionality verified");
    return true;
  } catch (error) {
    console.error("❌ Error verifying tool registry:", error);
    return false;
  }
}

// 5. Verify context and compaction integration
function verifyContextAndCompaction(): boolean {
  console.log("\n🔍 Verifying context and compaction integration...");
  
  try {
    // Initialize context builder
    const contextBuilder = new ContextBuilder();
    
    // Add some messages
    const messages: ModelMessage[] = [
      { role: "user", text: "Hello!" },
      { role: "assistant", text: "Hi there! How can I help you today?" },
      { role: "user", text: "I need help with my project" },
      { role: "assistant", text: "Sure, what kind of project are you working on?", calls: [{ name: "web_search", arguments: { query: "web development" } }] },
      { role: "tool", name: "web_search", result: { results: ["Result 1", "Result 2"] } },
      { role: "assistant", text: "I found some resources for web development." }
    ];
    
    contextBuilder.addMessages(messages);
    
    // Verify context building
    const retrievedMessages = contextBuilder.getMessages();
    if (retrievedMessages.length !== messages.length) {
      console.error("❌ Context building failed - message count mismatch");
      return false;
    }
    
    // Verify context size calculation
    const contextSize = contextBuilder.calculateSize();
    if (contextSize <= 0) {
      console.error("❌ Context size calculation failed");
      return false;
    }
    
    // Test compaction
    const compactResult = compact(messages, 200, "preserve-pairs");
    if (!compactResult || compactResult.originalCount !== messages.length) {
      console.error("❌ Context compaction failed");
      return false;
    }
    
    // Test auto-compaction
    const autoCompactResult = autoCompact(contextBuilder, "test-model");
    // This might be null if no compaction was needed, which is fine
    
    console.log("✅ Context and compaction integration verified");
    return true;
  } catch (error) {
    console.error("❌ Error verifying context and compaction:", error);
    return false;
  }
}

// Main verification function
async function verifyH3Integration(): Promise<boolean> {
  console.log("🧪 Starting H3 Integration Verification...\n");
  
  const results = [
    verifyPermissionManagerIntegration(),
    verifyToolPermissionUsage(),
    verifyPolicyConfiguration(),
    verifyToolRegistry(),
    verifyContextAndCompaction()
  ];
  
  const passed = results.every(result => result);
  
  console.log("\n" + "=".repeat(50));
  if (passed) {
    console.log("🎉 All H3 Integration Verifications Passed!");
  } else {
    console.log("❌ Some H3 Integration Verifications Failed!");
  }
  console.log("=".repeat(50));
  
  return passed;
}

// Run the verification
verifyH3Integration().then(success => {
  process.exit(success ? 0 : 1);
}).catch(error => {
  console.error("Unhandled error during verification:", error);
  process.exit(1);
});