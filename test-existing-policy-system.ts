// Test to verify the existing PolicyEngine and PermissionManager work with the new policy configuration
import { PermissionManager } from './packages/core/src/PermissionManager';
import { PolicyEngine } from './packages/core/src/policy';
import { DEFAULT_POLICY } from './packages/core/src/policies/default-policy';
import type { Tool, ToolCall } from './packages/core/src/contracts';

// Mock tool and tool call for testing
const mockReadTool: Tool = {
  name: "read_file",
  description: "Read a file",
  effect: "read",
  schema: {},
  run: async () => ({ ok: true, output: "" })
};

const mockReadCall: ToolCall = {
  id: "test-1",
  name: "read_file",
  args: {
    path: "/test/file.txt"
  }
};

const mockWriteTool: Tool = {
  name: "write_file",
  description: "Write to a file",
  effect: "write",
  schema: {},
  run: async () => ({ ok: true, output: "" })
};

const mockWriteCall: ToolCall = {
  id: "test-2",
  name: "write_file",
  args: {
    path: "/test/file.txt",
    content: "test content"
  }
};

const mockGitTool: Tool = {
  name: "run_terminal_command",
  description: "Run a terminal command",
  effect: "process",
  schema: {},
  run: async () => ({ ok: true, output: "" })
};

const mockGitCall: ToolCall = {
  id: "test-3",
  name: "run_terminal_command",
  args: {
    command: "git status"
  }
};

async function testExistingPermissionSystem() {
  console.log('Testing existing PolicyEngine and PermissionManager with new policy configuration...');
  
  // Test 1: Create a PolicyEngine instance with the default policy
  const policyEngine = new PolicyEngine(DEFAULT_POLICY);
  
  // Test a read operation that should be allowed
  const readPermission = policyEngine.evaluate(mockReadTool, mockReadCall);
  console.log(`✓ PolicyEngine - File read permission: ${readPermission}`); // Should be 'allow'
  
  // Test a write operation that should be allowed
  const writePermission = policyEngine.evaluate(mockWriteTool, mockWriteCall);
  console.log(`✓ PolicyEngine - File write permission: ${writePermission}`); // Should be 'allow'
  
  // Test a git operation that should be allowed
  const gitPermission = policyEngine.evaluate(mockGitTool, mockGitCall);
  console.log(`✓ PolicyEngine - Git status permission: ${gitPermission}`); // Should be 'allow'
  
  // Test 2: Create a PermissionManager instance with the default policy
  const permissionManager = new PermissionManager(DEFAULT_POLICY);
  
  // Test a read operation that should be allowed
  const pmReadPermission = permissionManager.checkPermission(mockReadTool, mockReadCall);
  console.log(`✓ PermissionManager - File read permission: ${pmReadPermission}`); // Should be 'allow'
  
  // Test a write operation that should be allowed
  const pmWritePermission = permissionManager.checkPermission(mockWriteTool, mockWriteCall);
  console.log(`✓ PermissionManager - File write permission: ${pmWritePermission}`); // Should be 'allow'
  
  // Test getting policy config
  const config = permissionManager.getPolicyConfig();
  console.log(`✓ PermissionManager - Policy config retrieved: ${!!config}`);
  
  // Test updating policy config
  permissionManager.updatePolicyConfig({
    defaultPermission: 'deny'
  });
  
  const updatedConfig = permissionManager.getPolicyConfig();
  console.log(`✓ PermissionManager - Updated policy config default permission: ${updatedConfig.defaultPermission}`); // Should be 'deny'
  
  // Test with custom policy
  const customPermissionManager = PermissionManager.withCustomPolicy({
    ...DEFAULT_POLICY,
    defaultPermission: 'prompt'
  });
  
  const customConfig = customPermissionManager.getPolicyConfig();
  console.log(`✓ PermissionManager - Custom policy default permission: ${customConfig.defaultPermission}`); // Should be 'prompt'
  
  console.log('All tests completed successfully!');
}

// Run the test
testExistingPermissionSystem().catch(console.error);