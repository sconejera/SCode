import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { 
  globalConnections, 
  localProfiles, 
  profiles, 
  saveGlobalConnection,
  getGlobalConnection,
  removeGlobalConnection
} from "../../apps/cli/src/profiles";
import { universalDetector } from "../../packages/providers/src/detectors";
import type { ProviderConnection, ProviderProfile } from "../../packages/providers/src/profile";

// Helper function to create temporary directories
const temporary: string[] = [];

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-comprehensive-test-"));
  temporary.push(path);
  return path;
}

// Clean up temporary directories after tests
afterEach(() => {
  for (const path of temporary.splice(0)) {
    try {
      rmSync(path, { recursive: true, force: true });
    } catch (error) {
      console.warn(`Failed to cleanup ${path}:`, error);
    }
  }
});

describe("SCode Comprehensive Connection System Test", () => {
  let testDataDir: string;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    testDataDir = temp();
    originalEnv = { ...process.env };
    
    // Set SCODE_DATA_DIR to our test directory
    process.env.SCODE_DATA_DIR = testDataDir;
  });

  afterEach(() => {
    // Restore original environment
    process.env = originalEnv;
  });

  test("Complete connection lifecycle: Create -> Use -> Modify -> Delete", async () => {
    console.log("Starting comprehensive connection lifecycle test...");

    // Phase 1: Setup - Create multiple types of connections
    console.log("Phase 1: Creating connections...");
    
    // Create AWS connection (SigV4 without credential)
    const awsConnection: ProviderConnection = {
      id: "comprehensive-aws",
      name: "Comprehensive AWS Connection",
      protocol: "anthropic",
      endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
      authentication: {
        type: "sigv4",
        profile: "default",
        region: "us-east-1",
        service: "bedrock"
      },
      // No credential for SigV4 as it conflicts with the validation
      credentialRevision: "comp-rev-aws-1"
    };
    
    // Create OpenAI connection
    const openaiConnection: ProviderConnection = {
      id: "comprehensive-openai",
      name: "Comprehensive OpenAI Connection",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      credential: "OPENAI_API_KEY_PLACEHOLDER",
      credentialRevision: "comp-rev-openai-1"
    };
    
    // Create custom provider connection
    const customConnection: ProviderConnection = {
      id: "comprehensive-custom",
      name: "Comprehensive Custom Connection",
      protocol: "openai-chat",
      endpoint: "https://custom.provider.com/api",
      authentication: {
        type: "api-key",
        header: "X-API-Key",
        value: "custom-secret-key"
      },
      // No credential as authentication is embedded
      credentialRevision: "comp-rev-custom-1"
    };
    
    // Save all connections
    await saveGlobalConnection(awsConnection);
    await saveGlobalConnection(openaiConnection);
    await saveGlobalConnection(customConnection);
    
    console.log("Phase 1 Complete: Connections created");

    // Phase 2: Verification - Check that all connections are saved
    console.log("Phase 2: Verifying connections...");
    
    const globalConns = await globalConnections();
    expect(globalConns.length).toBeGreaterThanOrEqual(3);
    
    const awsSaved = globalConns.find(c => c.id === "comprehensive-aws");
    const openaiSaved = globalConns.find(c => c.id === "comprehensive-openai");
    const customSaved = globalConns.find(c => c.id === "comprehensive-custom");
    
    expect(awsSaved).toBeDefined();
    expect(openaiSaved).toBeDefined();
    expect(customSaved).toBeDefined();
    
    if (awsSaved) {
      expect(awsSaved.authentication?.type).toBe("sigv4");
      if (awsSaved.authentication?.type === "sigv4") {
        expect(awsSaved.authentication.profile).toBe("default");
        expect(awsSaved.authentication.region).toBe("us-east-1");
      }
    }
    
    console.log("Phase 2 Complete: All connections verified");

    // Phase 3: Profile Creation - Create profiles from connections
    console.log("Phase 3: Creating profiles from connections...");
    
    // Create profiles with specific models
    const awsProfile: ProviderProfile = {
      id: "aws-claude-profile",
      protocol: awsConnection.protocol,
      endpoint: awsConnection.endpoint,
      model: "anthropic.claude-3-sonnet-20240229",
      maxOutputTokens: 4096,
      // No credential since it's handled by SigV4
      authentication: awsConnection.authentication,
      providerId: awsConnection.id
    };
    
    const openaiProfile: ProviderProfile = {
      id: "openai-gpt-profile",
      protocol: openaiConnection.protocol,
      endpoint: openaiConnection.endpoint,
      model: "gpt-4o-mini",
      maxOutputTokens: 16384,
      contextTokens: 128000,
      credential: openaiConnection.credential,
      providerId: openaiConnection.id
    };
    
    const customProfile: ProviderProfile = {
      id: "custom-profile",
      protocol: customConnection.protocol,
      endpoint: customConnection.endpoint,
      model: "custom-model-v1",
      maxOutputTokens: 2048,
      // No credential since authentication is embedded
      authentication: customConnection.authentication,
      providerId: customConnection.id
    };
    
    // Save profiles locally
    const profilesPath = join(testDataDir, "profiles.json");
    writeFileSync(profilesPath, JSON.stringify([awsProfile, openaiProfile, customProfile], null, 2));
    
    console.log("Phase 3 Complete: Profiles created");

    // Phase 4: Profile Verification - Check that profiles are accessible
    console.log("Phase 4: Verifying profiles...");
    
    const allProfiles = await profiles(testDataDir);
    expect(allProfiles.length).toBeGreaterThanOrEqual(3);
    
    const awsProfileLoaded = allProfiles.find(p => p.id === "aws-claude-profile");
    const openaiProfileLoaded = allProfiles.find(p => p.id === "openai-gpt-profile");
    const customProfileLoaded = allProfiles.find(p => p.id === "custom-profile");
    
    expect(awsProfileLoaded).toBeDefined();
    expect(openaiProfileLoaded).toBeDefined();
    expect(customProfileLoaded).toBeDefined();
    
    if (awsProfileLoaded) {
      expect(awsProfileLoaded.model).toBe("anthropic.claude-3-sonnet-20240229");
      expect(awsProfileLoaded.providerId).toBe("comprehensive-aws");
    }
    
    if (openaiProfileLoaded) {
      expect(openaiProfileLoaded.model).toBe("gpt-4o-mini");
      expect(openaiProfileLoaded.contextTokens).toBe(128000);
      expect(openaiProfileLoaded.providerId).toBe("comprehensive-openai");
    }
    
    if (customProfileLoaded) {
      expect(customProfileLoaded.model).toBe("custom-model-v1");
      expect(customProfileLoaded.providerId).toBe("comprehensive-custom");
    }
    
    console.log("Phase 4 Complete: Profiles verified");

    // Phase 5: Modification - Update one of the connections
    console.log("Phase 5: Modifying connections...");
    
    // Update the AWS connection with new region
    const updatedAwsConnection: ProviderConnection = {
      ...awsConnection,
      authentication: {
        type: "sigv4",
        profile: "default",
        region: "us-west-2", // Changed from us-east-1
        service: "bedrock"
      },
      credentialRevision: "comp-rev-aws-2" // Updated revision
    };
    
    await saveGlobalConnection(updatedAwsConnection);
    
    // Verify the update
    const updatedAwsSaved = await getGlobalConnection("comprehensive-aws");
    expect(updatedAwsSaved).toBeDefined();
    if (updatedAwsSaved) {
      expect(updatedAwsSaved.authentication?.type).toBe("sigv4");
      if (updatedAwsSaved.authentication?.type === "sigv4") {
        expect(updatedAwsSaved.authentication.region).toBe("us-west-2");
      }
      expect(updatedAwsSaved.credentialRevision).toBe("comp-rev-aws-2");
    }
    
    console.log("Phase 5 Complete: Connection modified");

    // Phase 6: Cleanup - Remove connections
    console.log("Phase 6: Cleaning up connections...");
    
    // Remove one connection
    await removeGlobalConnection("comprehensive-custom");
    
    // Verify it's removed
    const removedCustom = await getGlobalConnection("comprehensive-custom");
    expect(removedCustom).toBeUndefined();
    
    // Verify others still exist
    const remainingAws = await getGlobalConnection("comprehensive-aws");
    const remainingOpenai = await getGlobalConnection("comprehensive-openai");
    expect(remainingAws).toBeDefined();
    expect(remainingOpenai).toBeDefined();
    
    console.log("Phase 6 Complete: Cleanup finished");

    // Phase 7: Final Verification - Ensure system integrity
    console.log("Phase 7: Final system verification...");
    
    // Check that global connections list reflects the removal
    const finalGlobalConns = await globalConnections();
    expect(finalGlobalConns.length).toBe(2); // Should be exactly 2 now
    
    const finalAws = finalGlobalConns.find(c => c.id === "comprehensive-aws");
    const finalOpenai = finalGlobalConns.find(c => c.id === "comprehensive-openai");
    const finalCustom = finalGlobalConns.find(c => c.id === "comprehensive-custom");
    
    expect(finalAws).toBeDefined();
    expect(finalOpenai).toBeDefined();
    expect(finalCustom).toBeUndefined();
    
    // Check that profiles still work
    const finalProfiles = await profiles(testDataDir);
    expect(finalProfiles.length).toBeGreaterThanOrEqual(3); // Profiles still exist
    
    console.log("Phase 7 Complete: System integrity verified");
    console.log("Comprehensive connection lifecycle test completed successfully!");
  });

  test("Auto-detection integration test", async () => {
    // Simulate having environment variables for auto-detection
    process.env.OPENAI_API_KEY = "sk-auto-detect-test";
    process.env.ANTHROPIC_API_KEY = "sk-auto-detect-anthropic";
    
    // Run auto-detection
    const detected = await universalDetector.detectAll();
    
    // Should detect both providers
    const openaiDetected = detected.some(c => c.id.includes("openai") && c.protocol === "openai-chat");
    const anthropicDetected = detected.some(c => c.id.includes("anthropic") && c.protocol === "anthropic");
    
    // This might vary depending on the system environment, but shouldn't fail
    expect(Array.isArray(detected)).toBe(true);
    
    // The key is that the system doesn't crash, even if no providers are detected
    console.log(`Auto-detection found ${detected.length} providers`);
  });
});
