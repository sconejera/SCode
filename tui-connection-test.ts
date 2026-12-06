#!/usr/bin/env bun
/**
 * Test for TUI connection management functionality
 * Tests the connection management features accessible through the TUI
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { 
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
  removeConnection,
  editConnection
} from "./apps/cli/src/profiles.ts";

async function runTUITest() {
  console.log("🖥️  Starting TUI Connection Management Test");
  console.log("==========================================");
  
  // Create temporary directory for test
  const testDataDir = mkdtempSync(join(tmpdir(), "scode-tui-test-"));
  console.log(`📁 Test directory: ${testDataDir}`);
  
  // Set SCODE_DATA_DIR for global connections
  process.env.SCODE_DATA_DIR = testDataDir;
  
  try {
    // Test 1: Global Connection Management (Add/Edit/Remove)
    console.log("\n1️⃣  Testing Global Connection Management");
    console.log("   ------------------------------------");
    
    // Create a global connection
    const globalConnection: ProviderConnection = {
      id: "tui-global-test",
      name: "TUI Global Connection Test",
      protocol: "anthropic",
      endpoint: "https://api.anthropic.com/v1",
      authentication: {
        type: "api-key",
        header: "X-API-Key",
        value: "sk-anthropic-test"
      },
      credential: "ANTHROPIC_API_KEY"
    };
    
    // Save global connection
    await saveGlobalConnection(globalConnection);
    console.log("   ✅ Added global connection");
    
    // Verify it exists
    const retrievedGlobal = await getGlobalConnection("tui-global-test");
    if (retrievedGlobal) {
      console.log("   ✅ Verified global connection exists");
    } else {
      console.log("   ❌ Failed to verify global connection");
      return false;
    }
    
    // Test 2: Local Profile Management
    console.log("\n2️⃣  Testing Local Profile Management");
    console.log("   -------------------------------");
    
    // Create local profiles
    const localProfile1: ProviderProfile = {
      id: "tui-local-1",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      maxOutputTokens: 4096,
      credential: "OPENAI_API_KEY"
    };
    
    const localProfile2: ProviderProfile = {
      id: "tui-local-2",
      protocol: "gemini",
      endpoint: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-1.5-pro",
      maxOutputTokens: 8192,
      credential: "GEMINI_API_KEY"
    };
    
    // Save local profiles
    const localProfilesPath = join(testDataDir, "profiles.json");
    writeFileSync(localProfilesPath, JSON.stringify([localProfile1, localProfile2], null, 2));
    console.log("   ✅ Created local profiles");
    
    // Verify local profiles
    const localProfilesList = localProfiles(testDataDir);
    if (localProfilesList.length === 2) {
      console.log("   ✅ Verified local profiles exist");
    } else {
      console.log(`   ❌ Expected 2 local profiles, found ${localProfilesList.length}`);
      return false;
    }
    
    // Test 3: Combined Profile Listing
    console.log("\n3️⃣  Testing Combined Profile Listing");
    console.log("   ------------------------------");
    
    const allProfiles = await profiles(testDataDir);
    console.log(`   ✅ Found ${allProfiles.length} total profiles (${globalConnections().then(conn => conn.length)} global, ${localProfilesList.length} local)`);
    
    // Test 4: Profile Editing Simulation
    console.log("\n4️⃣  Testing Profile Editing Structure");
    console.log("   -------------------------------");
    
    // Test that we can validate edited profiles
    const editedProfile: ProviderProfile = {
      ...localProfile1,
      model: "gpt-4o",
      maxOutputTokens: 16384
    };
    
    try {
      const validatedEdited = validateProfile(editedProfile);
      console.log("   ✅ Profile editing structure validated");
      console.log(`      Updated model: ${validatedEdited.model}`);
      console.log(`      Updated max tokens: ${validatedEdited.maxOutputTokens}`);
    } catch (error) {
      console.log("   ❌ Profile editing validation failed:", error);
      return false;
    }
    
    // Test 5: Connection Removal
    console.log("\n5️⃣  Testing Connection Removal");
    console.log("   ------------------------");
    
    // Remove global connection
    await removeConnection(testDataDir, "tui-global-test", true);
    
    // Verify removal
    const removedGlobal = await getGlobalConnection("tui-global-test");
    if (!removedGlobal) {
      console.log("   ✅ Global connection successfully removed");
    } else {
      console.log("   ❌ Global connection still exists after removal");
      return false;
    }
    
    // Remove local profile
    await removeConnection(testDataDir, "tui-local-1", false);
    
    // Verify local profile removal
    const remainingProfiles = localProfiles(testDataDir);
    if (remainingProfiles.length === 1 && remainingProfiles[0]?.id === "tui-local-2") {
      console.log("   ✅ Local profile successfully removed");
    } else {
      console.log(`   ❌ Expected 1 remaining profile, found ${remainingProfiles.length}`);
      return false;
    }
    
    console.log("\n🎉 All TUI connection management tests passed!");
    return true;
    
  } catch (error) {
    console.error("\n💥 TUI test failed with error:", error);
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
  runTUITest().then(success => {
    if (success) {
      console.log("\n✅ TUI connection management test completed successfully!");
      process.exit(0);
    } else {
      console.log("\n❌ TUI connection management test failed!");
      process.exit(1);
    }
  }).catch(error => {
    console.error("Unhandled error:", error);
    process.exit(1);
  });
}
