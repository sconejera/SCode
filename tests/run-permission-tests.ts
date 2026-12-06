#!/usr/bin/env bun
/**
 * Test runner for PermissionManager test suite
 */

import { spawn } from "child_process";

console.log("🏃 Running PermissionManager Test Suite...\n");

// Test files to run
const testFiles = [
  "tests/permission-manager/permission-manager.unit.test.ts",
  "tests/permission-manager/permission-manager.integration.test.ts",
  "tests/permission-manager/permission-manager.error-handling.test.ts",
  "tests/permission-manager/permission-manager.singleton.test.ts",
  "tests/permission-manager/permission-manager.edge-cases.test.ts",
  "tests/permission-manager/tool-integration.test.ts",
  "tests/permission-manager/performance.benchmark.test.ts",
  "tests/permission-manager/policy-enforcement.test.ts"
];

// Run tests sequentially
async function runTests() {
  let passed = 0;
  let failed = 0;
  
  for (const testFile of testFiles) {
    console.log(`🧪 Running ${testFile}...`);
    
    try {
      const child = spawn("bun", ["test", testFile], {
        stdio: "inherit"
      });
      
      await new Promise<void>((resolve, reject) => {
        child.on("close", (code) => {
          if (code === 0) {
            console.log(`✅ ${testFile} passed\n`);
            passed++;
            resolve();
          } else {
            console.log(`❌ ${testFile} failed\n`);
            failed++;
            resolve(); // Continue with other tests
          }
        });
        
        child.on("error", (error) => {
          console.log(`💥 ${testFile} encountered an error: ${error.message}\n`);
          failed++;
          resolve(); // Continue with other tests
        });
      });
    } catch (error) {
      console.log(`💥 Failed to run ${testFile}: ${error}\n`);
      failed++;
    }
  }
  
  // Summary
  console.log("\n" + "=".repeat(50));
  console.log("📊 Test Suite Summary:");
  console.log(`✅ Passed: ${passed}`);
  console.log(`❌ Failed: ${failed}`);
  console.log(`📋 Total:  ${passed + failed}`);
  console.log("=".repeat(50));
  
  if (failed > 0) {
    console.log("\n⚠️  Some tests failed. Please review the output above.");
    process.exit(1);
  } else {
    console.log("\n🎉 All tests passed!");
    process.exit(0);
  }
}

// Run the tests
runTests().catch(error => {
  console.error("Failed to run tests:", error);
  process.exit(1);
});
