import { 
  verifyPermissionManagerPolicyEngineIntegration,
  verifyToolsPermissionSystemIntegration,
  verifyPolicyConfigurationLoading,
  verifyToolRegistration,
  verifyContextAndCompactionIntegration,
  runH3IntegrationVerificationSummary
} from "./packages/core/src/integration/h3-integration.ts";

console.log("Starting H3 Integration Verification Tests...\n");

// Run each test individually and log results
console.log("1. Testing PermissionManager-PolicyEngine Integration...");
const result1 = verifyPermissionManagerPolicyEngineIntegration();
console.log(JSON.stringify(result1, null, 2));
console.log("\n---\n");

console.log("2. Testing Tools Permission System Integration...");
const result2 = verifyToolsPermissionSystemIntegration();
console.log(JSON.stringify(result2, null, 2));
console.log("\n---\n");

console.log("3. Testing Policy Configuration Loading...");
const result3 = verifyPolicyConfigurationLoading();
console.log(JSON.stringify(result3, null, 2));
console.log("\n---\n");

console.log("4. Testing Tool Registration...");
const result4 = verifyToolRegistration();
console.log(JSON.stringify(result4, null, 2));
console.log("\n---\n");

console.log("5. Testing Context and Compaction Integration...");
const result5 = verifyContextAndCompactionIntegration();
console.log(JSON.stringify(result5, null, 2));
console.log("\n---\n");

console.log("Running Summary Report...");
const summary = runH3IntegrationVerificationSummary();
console.log(JSON.stringify(summary, null, 2));

