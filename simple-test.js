// Simple test to verify the H3 integration components work
const fs = require('fs');

console.log("=== H3 Integration Verification Test ===\n");

try {
  // Test 1: Check if required files exist
  console.log("1. Checking required files...");
  
  const requiredFiles = [
    './packages/core/src/integration/h3-integration.ts',
    './packages/core/src/PermissionManager.ts',
    './packages/core/src/PolicyEngine.ts',
    './packages/core/src/tools/registry.ts',
    './packages/core/src/context.ts',
    './packages/core/src/compaction.ts'
  ];
  
  let allFilesExist = true;
  for (const file of requiredFiles) {
    if (fs.existsSync(file)) {
      console.log(`   ✓ ${file} exists`);
    } else {
      console.log(`   ✗ ${file} missing`);
      allFilesExist = false;
    }
  }
  
  if (!allFilesExist) {
    console.log("   ERROR: Some required files are missing!");
    process.exit(1);
  } else {
    console.log("   All required files found.");
  }
  
  console.log("\n2. Checking TypeScript compilation...");
  
  // Try to compile the integration file to check for errors
  const { execSync } = require('child_process');
  try {
    execSync('npx tsc --noEmit packages/core/src/integration/h3-integration.ts', { 
      cwd: '/mnt/c/Users/seb69/SCode',
      stdio: 'pipe'
    });
    console.log("   ✓ TypeScript compilation successful");
  } catch (compileError) {
    console.log("   ✗ TypeScript compilation failed:");
    console.log("   ", compileError.message);
  }
  
  console.log("\n3. Checking exports in h3-integration.ts...");
  
  // Read the file and check exports
  const content = fs.readFileSync('./packages/core/src/integration/h3-integration.ts', 'utf8');
  const exportFunctions = [
    'verifyPermissionManagerPolicyEngineIntegration',
    'verifyToolsPermissionSystemIntegration',
    'verifyPolicyConfigurationLoading',
    'verifyToolRegistration',
    'verifyContextAndCompactionIntegration'
  ];
  
  let allExportsFound = true;
  for (const func of exportFunctions) {
    if (content.includes(`export function ${func}`)) {
      console.log(`   ✓ ${func} exported`);
    } else {
      console.log(`   ✗ ${func} not exported`);
      allExportsFound = false;
    }
  }
  
  if (allExportsFound) {
    console.log("   All verification functions are exported correctly.");
  } else {
    console.log("   ERROR: Some verification functions are not properly exported.");
  }
  
  console.log("\n4. Checking class constructors...");
  
  // Check if we can create instances of the key classes
  try {
    // Try reading key files to check their structure
    const pmContent = fs.readFileSync('./packages/core/src/PermissionManager.ts', 'utf8');
    const peContent = fs.readFileSync('./packages/core/src/PolicyEngine.ts', 'utf8');
    const trContent = fs.readFileSync('./packages/core/src/tools/registry.ts', 'utf8');
    const ctxContent = fs.readFileSync('./packages/core/src/context.ts', 'utf8');
    
    // Check for constructor presence
    if (pmContent.includes('constructor')) {
      console.log("   ✓ PermissionManager has constructor");
    } else {
      console.log("   ✗ PermissionManager missing constructor");
    }
    
    if (peContent.includes('constructor')) {
      console.log("   ✓ PolicyEngine has constructor");
    } else {
      console.log("   ✗ PolicyEngine missing constructor");
    }
    
    if (trContent.includes('constructor')) {
      console.log("   ✓ ToolRegistry has constructor");
    } else {
      console.log("   ✗ ToolRegistry missing constructor");
    }
    
    if (ctxContent.includes('constructor')) {
      console.log("   ✓ ContextBuilder has constructor");
    } else {
      console.log("   ✗ ContextBuilder missing constructor");
    }
    
  } catch (error) {
    console.log("   ✗ Failed to check class constructors:", error.message);
  }
  
  console.log("\n=== Test Summary ===");
  console.log("Basic structural verification completed.");
  console.log("For detailed functional testing, integration tests would need to be run with proper environment setup.");
  
} catch (error) {
  console.error("ERROR:", error.message);
  process.exit(1);
}
