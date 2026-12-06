const fs = require('fs');

console.log("=== H3 Integration Components Verification ===\n");

// Test 1: Check core component files exist
console.log("1. Checking core component files...");

const coreComponents = [
  { name: "PermissionManager", path: "packages/core/src/PermissionManager.ts" },
  { name: "PolicyEngine", path: "packages/core/src/PolicyEngine.ts" },
  { name: "ToolRegistry", path: "packages/core/src/tools/registry.ts" },
  { name: "ContextBuilder", path: "packages/core/src/context.ts" },
  { name: "Compaction", path: "packages/core/src/compaction.ts" },
  { name: "H3 Integration", path: "packages/core/src/integration/h3-integration.ts" }
];

let allComponentsFound = true;
for (const component of coreComponents) {
  if (fs.existsSync(component.path)) {
    console.log(`   ✓ ${component.name} (${component.path})`);
  } else {
    console.log(`   ✗ ${component.name} (${component.path}) - MISSING`);
    allComponentsFound = false;
  }
}

console.log();

// Test 2: Analyze integration file structure
console.log("2. Analyzing H3 Integration file structure...");

if (fs.existsSync("packages/core/src/integration/h3-integration.ts")) {
  const integrationContent = fs.readFileSync("packages/core/src/integration/h3-integration.ts", "utf8");
  
  // Check for required functions
  const requiredFunctions = [
    "verifyPermissionManagerPolicyEngineIntegration",
    "verifyToolsPermissionSystemIntegration", 
    "verifyPolicyConfigurationLoading",
    "verifyToolRegistration",
    "verifyContextAndCompactionIntegration"
  ];
  
  let functionsFound = 0;
  for (const func of requiredFunctions) {
    if (integrationContent.includes(`export function ${func}`)) {
      console.log(`   ✓ ${func}`);
      functionsFound++;
    } else {
      console.log(`   ✗ ${func} - NOT FOUND`);
    }
  }
  
  console.log(`   Found ${functionsFound}/${requiredFunctions.length} required functions`);
  
  // Check for dependencies
  const dependencies = [
    "PermissionManager",
    "PolicyEngine", 
    "toolRegistry",
    "ContextBuilder",
    "compact"
  ];
  
  console.log("\n   Checking for dependency imports...");
  let depsFound = 0;
  for (const dep of dependencies) {
    if (integrationContent.includes(dep)) {
      console.log(`   ✓ ${dep}`);
      depsFound++;
    } else {
      console.log(`   ? ${dep} - May be indirectly imported`);
    }
  }
  
} else {
  console.log("   ✗ H3 Integration file not found");
}

console.log();

// Test 3: Check TypeScript compilation ability
console.log("3. Checking TypeScript syntax...");

try {
  const { execSync } = require('child_process');
  
  // Check if tsc is available
  try {
    execSync('npx tsc --version', { cwd: '/mnt/c/Users/seb69/SCode', stdio: 'pipe' });
    
    // Try to compile with syntactic checks only (no emit)
    try {
      execSync('npx tsc --noEmit --skipLibCheck packages/core/src/integration/h3-integration.ts', { 
        cwd: '/mnt/c/Users/seb69/SCode',
        stdio: 'pipe'
      });
      console.log("   ✓ TypeScript syntax is valid");
    } catch (syntaxError) {
      console.log("   ⚠ TypeScript syntax check had issues:");
      const errorMsg = syntaxError.message || syntaxError.stdout.toString();
      // Show just the first few lines of the error
      const lines = errorMsg.split('\n').slice(0, 5);
      for (const line of lines) {
        if (line.trim()) console.log(`      ${line}`);
      }
    }
  } catch (e) {
    console.log("   - tsc not available, skipping syntax check");
  }
} catch (error) {
  console.log("   - Unable to check TypeScript syntax");
}

console.log();

// Test 4: Verify policy types consistency
console.log("4. Checking policy types consistency...");

const typesPath = "packages/core/src/policies/types/index.ts";
if (fs.existsSync(typesPath)) {
  const typesContent = fs.readFileSync(typesPath, "utf8");
  
  // Check if Permission is properly defined
  if (typesContent.includes("export type Permission = 'allow' | 'deny' | 'prompt';")) {
    console.log("   ✓ Permission type defined correctly");
  } else {
    console.log("   ✗ Permission type missing or malformed");
  }
  
  // Check that PermissionDecision is no longer defined
  if (!typesContent.includes("export type PermissionDecision")) {
    console.log("   ✓ PermissionDecision type correctly removed");
  } else {
    console.log("   ⚠ PermissionDecision type should be removed");
  }
} else {
  console.log("   ✗ Policy types file not found");
}

console.log();

// Final summary
console.log("=== Summary ===");
console.log("H3 Integration verification components analyzed.");
console.log("For full functional testing, integration tests should be run in the proper environment.");

