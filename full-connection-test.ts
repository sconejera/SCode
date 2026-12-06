#!/usr/bin/env bun
/**
 * Full integration test for SCode connection system
 * Tests the complete workflow from detection to storage to usage
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { 
  universalDetector,
  validateProfile,
  type ProviderProfile,
  type ProviderConnection
} from "./packages/providers/src/index.ts";
import { 
  globalConnections,
  localProfiles,
  profiles,
  saveGlobalConnection,
  getGlobalConnection,
  removeGlobalConnection
} from "./apps/cli/src/profiles.ts";

async function runFullIntegrationTest() {
  console.log("🧪 Starting Full SCode Connection System Integration Test");
  console.log("========================================================");
  
  // Create temporary directory for test
  const testDataDir = mkdtempSync(join(tmpdir(), "scode-full-test-"));
  console.log(`📁 Test directory: ${testDataDir}`);
  
  // Set SCODE_DATA_DIR for global connections
  process.env.SCODE_DATA_DIR = testDataDir;
  
  try {
    // Test 1: Automatic Detection
    console.log("\n1️⃣  Testing Automatic Detection");
    console.log("   ----------------------------");
    
    // Set up environment variables for testing
    process.env.OPENAI_API_KEY = "sk-test-openai-key";
    
    const detected = await universalDetector.detectAll();
    console.log(`   🔍 Detected ${detected.length} provider configurations`);
    
    // Test 2: Connection Storage
    console.log("\n2️⃣  Testing Connection Storage");
    console.log("   -------------------------");
    
    // Create test connections
    const testConnection: ProviderConnection = {
      id: "test-openai-connection",
      name: "Test OpenAI Connection",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      authentication: {
        type: "api-key",
        header: "Authorization",
        value: "Bearer sk-test-key"
      },
      credential: "OPENAI_API_KEY"
    };
    
    // Save global connection
    await saveGlobalConnection(testConnection);
    console.log("   ✅ Saved global connection");
    
    // Retrieve global connection
    const retrievedConnection = await getGlobalConnection("test-openai-connection");
    if (retrievedConnection) {
      console.log("   ✅ Retrieved global connection");
      console.log(`      ID: ${retrievedConnection.id}`);
      console.log(`      Name: ${retrievedConnection.name}`);
      console.log(`      Endpoint: ${retrievedConnection.endpoint}`);
    } else {
      console.log("   ❌ Failed to retrieve global connection");
      return false;
    }
    
    // Test 3: Profile Creation Structure
    console.log("\n3️⃣  Testing Profile Creation Structure");
    console.log("   -------------------------------");
    
    // Create a profile from the connection
    const profileFromConnection: ProviderProfile = {
      id: "test-openai-profile",
      protocol: testConnection.protocol,
      endpoint: testConnection.endpoint,
      model: "gpt-4o-mini",
      maxOutputTokens: 4096,
      credential: testConnection.credential,
      authentication: testConnection.authentication,
      providerId: testConnection.id
    };
    
    // Validate the profile
    try {
      const validatedProfile = validateProfile(profileFromConnection);
      console.log("   ✅ Profile validation successful");
      console.log(`      Profile ID: ${validatedProfile.id}`);
      console.log(`      Model: ${validatedProfile.model}`);
      console.log(`      Protocol: ${validatedProfile.protocol}`);
    } catch (error) {
      console.log("   ❌ Profile validation failed:", error);
      return false;
    }
    
    // Test 4: Profile Listing
    console.log("\n4️⃣  Testing Profile Listing");
    console.log("   --------------------");
    
    // Save as local profile
    const localProfilesPath = join(testDataDir, "profiles.json");
    writeFileSync(localProfilesPath, JSON.stringify([profileFromConnection], null, 2));
    
    // Get all profiles
    const allProfiles = await profiles(testDataDir);
    console.log(`   ✅ Found ${allProfiles.length} total profiles`);
    
    const globalConns = await globalConnections();
    console.log(`   ✅ Found ${globalConns.length} global connections`);
    
    const localProfileList = localProfiles(testDataDir);
    console.log(`   ✅ Found ${localProfileList.length} local profiles`);
    
    // Test 5: Connection Deletion
    console.log("\n5️⃣  Testing Connection Deletion");
    console.log("   -------------------------");
    
    // Delete the global connection
    await removeGlobalConnection("test-openai-connection");
    
    // Verify deletion
    const deletedConnection = await getGlobalConnection("test-openai-connection");
    if (!deletedConnection) {
      console.log("   ✅ Global connection successfully deleted");
    } else {
      console.log("   ❌ Global connection still exists after deletion");
      return false;
    }
    
    console.log("\n🎉 All tests passed! The SCode connection system is working correctly.");
    return true;
    
  } catch (error) {
    console.error("\n💥 Test failed with error:", error);
    return false;
  } finally {
    // Clean up temporary directory
    try {
      rmSync(testDataDir, { recursive: true, force: true });
      console.log(`\n🧹 Cleaned up test directory: ${testDataDir}`);
    } catch (cleanupError) {
      console.log(`\n⚠️  Failed to clean up test directory: ${cleanupError}`);
    }
  }
}

// Run the test
if (import.meta.main) {
  runFullIntegrationTest().then(success => {
    if (success) {
      console.log("\n✅ Full integration test completed successfully!");
      process.exit(0);
    } else {
      console.log("\n❌ Full integration test failed!");
      process.exit(1);
    }
  }).catch(error => {
    console.error("Unhandled error:", error);
    process.exit(1);
  });
}
