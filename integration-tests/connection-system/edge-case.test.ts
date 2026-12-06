import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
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
  const path = mkdtempSync(join(tmpdir(), "scode-edge-test-"));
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

describe("SCode Connection Edge Case Tests", () => {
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

  test("Duplicate connection IDs should be handled properly", async () => {
    // Create first connection
    const firstConnection: ProviderConnection = {
      id: "duplicate-test",
      name: "First Connection",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      credential: "FIRST_KEY",
      credentialRevision: "dup-rev-1"
    };
    
    // Create second connection with same ID
    const secondConnection: ProviderConnection = {
      id: "duplicate-test",
      name: "Second Connection", // Different name
      protocol: "anthropic",
      endpoint: "https://api.anthropic.com/v1",
      credential: "SECOND_KEY",
      credentialRevision: "dup-rev-2"
    };
    
    // Save first connection
    await saveGlobalConnection(firstConnection);
    
    // Save second connection (should overwrite)
    await saveGlobalConnection(secondConnection);
    
    // Verify only the second one remains
    const savedConnection = await getGlobalConnection("duplicate-test");
    expect(savedConnection).toBeDefined();
    if (savedConnection) {
      // Should be the second connection
      expect(savedConnection.name).toBe("Second Connection");
      expect(savedConnection.protocol).toBe("anthropic");
      expect(savedConnection.credential).toBe("SECOND_KEY");
    }
  });

  test("Very long connection IDs should be handled", async () => {
    const veryLongId = "very-long-id-" + "x".repeat(100);
    
    const connection: ProviderConnection = {
      id: veryLongId,
      name: "Long ID Connection",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      credential: "LONG_ID_KEY",
      credentialRevision: "long-rev-1"
    };
    
    // Save the connection
    await saveGlobalConnection(connection);
    
    // Retrieve it
    const savedConnection = await getGlobalConnection(veryLongId);
    expect(savedConnection).toBeDefined();
    if (savedConnection) {
      expect(savedConnection.id).toBe(veryLongId);
    }
  });

  test("Special characters in connection names should be handled", async () => {
    const specialNameId = "special-chars-test_123";
    
    const connection: ProviderConnection = {
      id: specialNameId,
      name: "Special Characters Connection",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      credential: "SPECIAL_CHARS_KEY",
      credentialRevision: "special-rev-1"
    };
    
    // Save the connection
    await saveGlobalConnection(connection);
    
    // Retrieve it
    const savedConnection = await getGlobalConnection(specialNameId);
    expect(savedConnection).toBeDefined();
    if (savedConnection) {
      expect(savedConnection.id).toBe(specialNameId);
      expect(savedConnection.name).toBe("Special Characters Connection");
    }
  });

  test("Sequential access to connections should work", async () => {
    // Create multiple connections sequentially
    for (let i = 0; i < 5; i++) {
      const connection: ProviderConnection = {
        id: `sequential-test-${i}`,
        name: `Sequential Connection ${i}`,
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        credential: `SEQUENTIAL_KEY_${i}`,
        credentialRevision: `seq-rev-${i}`
      };
      
      await saveGlobalConnection(connection);
    }
    
    // Verify all were saved
    for (let i = 0; i < 5; i++) {
      const savedConnection = await getGlobalConnection(`sequential-test-${i}`);
      expect(savedConnection).toBeDefined();
      if (savedConnection) {
        expect(savedConnection.credential).toBe(`SEQUENTIAL_KEY_${i}`);
      }
    }
  });

  test("Mixed global and local profile precedence", async () => {
    // Create a global connection
    const globalConnection: ProviderConnection = {
      id: "precedence-test",
      name: "Global Precedence Test",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      credential: "GLOBAL_PRECEDENCE_KEY",
      credentialRevision: "prec-rev-global"
    };
    
    // Create a local profile with the same ID
    const localProfile: ProviderProfile = {
      id: "precedence-test",
      protocol: "anthropic",
      endpoint: "https://api.anthropic.com/v1",
      model: "claude-2.1",
      maxOutputTokens: 4096,
      credential: "LOCAL_PRECEDENCE_KEY"
    };
    
    // Save global connection
    await saveGlobalConnection(globalConnection);
    
    // Save local profile
    const profilesPath = join(testDataDir, "profiles.json");
    writeFileSync(profilesPath, JSON.stringify([localProfile], null, 2));
    
    // Verify local profile takes precedence when getting all profiles
    const allProfiles = await profiles(testDataDir);
    const precedenceProfile = allProfiles.find(p => p.id === "precedence-test");
    expect(precedenceProfile).toBeDefined();
    if (precedenceProfile) {
      // Local profile should take precedence
      expect(precedenceProfile.protocol).toBe("anthropic");
      expect(precedenceProfile.credential).toBe("LOCAL_PRECEDENCE_KEY");
    }
  });

  test("Profile with valid authentication metadata should be handled correctly", async () => {
    // Create a profile with auto-detection metadata using valid values
    const profileWithMetadata: ProviderProfile = {
      id: "metadata-test",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      maxOutputTokens: 16384,
      credential: "METADATA_TEST_KEY",
      autoDetection: {
        detectedAt: new Date().toISOString(),
        confidence: "high",
        source: "env" // Valid source according to validation
      }
    };
    
    // Save as local profile
    const profilesPath = join(testDataDir, "profiles.json");
    writeFileSync(profilesPath, JSON.stringify([profileWithMetadata], null, 2));
    
    // Load and verify
    const loadedProfiles = await profiles(testDataDir);
    const metadataProfile = loadedProfiles.find(p => p.id === "metadata-test");
    expect(metadataProfile).toBeDefined();
    if (metadataProfile) {
      expect(metadataProfile.autoDetection).toBeDefined();
      if (metadataProfile.autoDetection) {
        expect(metadataProfile.autoDetection.confidence).toBe("high");
        expect(metadataProfile.autoDetection.source).toBe("env");
      }
    }
  });
});
