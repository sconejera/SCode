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
  const path = mkdtempSync(join(tmpdir(), "scode-practical-test-"));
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

describe("SCode Practical Connection Tests", () => {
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

  test("Complete workflow: Detect -> Store Global -> Use in Profiles", async () => {
    // Step 1: Simulate having OpenAI API key in environment
    process.env.OPENAI_API_KEY = "sk-practical-test-key";
    
    // Step 2: Detect available providers
    const detected = await universalDetector.detectAll();
    expect(Array.isArray(detected)).toBe(true);
    
    const openaiProviders = detected.filter(c => c.id.includes("openai"));
    expect(openaiProviders.length).toBeGreaterThan(0);
    
    // Step 3: Convert detected configuration to a global connection
    const detectedConfig = openaiProviders[0]!;
    const connection: ProviderConnection = {
      id: "practical-openai-connection",
      name: "OpenAI API Connection",
      protocol: detectedConfig.protocol,
      endpoint: detectedConfig.endpoint,
      authentication: undefined, // Will use environment variable
      credential: detectedConfig.credential,
      credentialRevision: "practical-rev-1"
    };
    
    // Step 4: Save as global connection
    await saveGlobalConnection(connection);
    
    // Step 5: Verify the connection was saved
    const savedConnection = await getGlobalConnection("practical-openai-connection");
    expect(savedConnection).toBeDefined();
    if (savedConnection) {
      expect(savedConnection.id).toBe("practical-openai-connection");
      expect(savedConnection.protocol).toBe("openai-chat");
      expect(savedConnection.credential).toBe("OPENAI_API_KEY");
    }
    
    // Step 6: Verify it appears in global connections list
    const globalConns = await globalConnections();
    const practicalConn = globalConns.find(c => c.id === "practical-openai-connection");
    expect(practicalConn).toBeDefined();
    
    // Step 7: Verify it can be used in profiles
    const allProfiles = await profiles(testDataDir);
    // It won't automatically appear as a profile because it needs a model selected
    // But we can manually create a profile from it
    
    const profileFromConnection: ProviderProfile = {
      id: "practical-openai-profile",
      protocol: connection.protocol,
      endpoint: connection.endpoint,
      model: "gpt-4o-mini",
      maxOutputTokens: 16384,
      credential: connection.credential,
      providerId: connection.id
    };
    
    // Save this profile locally
    const profilesPath = join(testDataDir, "profiles.json");
    writeFileSync(profilesPath, JSON.stringify([profileFromConnection], null, 2));
    
    // Step 8: Verify the profile is now available
    const updatedProfiles = await profiles(testDataDir);
    const practicalProfile = updatedProfiles.find(p => p.id === "practical-openai-profile");
    expect(practicalProfile).toBeDefined();
    if (practicalProfile) {
      expect(practicalProfile.id).toBe("practical-openai-profile");
      expect(practicalProfile.model).toBe("gpt-4o-mini");
      expect(practicalProfile.providerId).toBe("practical-openai-connection");
    }
  });

  test("Multiple providers workflow", async () => {
    // Simulate having multiple API keys
    process.env.OPENAI_API_KEY = "sk-multi-openai-test";
    process.env.ANTHROPIC_API_KEY = "sk-multi-anthropic-test";
    
    // Detect all providers
    const detected = await universalDetector.detectAll();
    const openaiProviders = detected.filter(c => c.id.includes("openai"));
    const anthropicProviders = detected.filter(c => c.id.includes("anthropic"));
    
    expect(openaiProviders.length).toBeGreaterThan(0);
    expect(anthropicProviders.length).toBeGreaterThan(0);
    
    // Create global connections for both
    const openaiConnection: ProviderConnection = {
      id: "multi-openai",
      name: "Multi OpenAI",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      credential: "OPENAI_API_KEY",
      credentialRevision: "multi-rev-1"
    };
    
    const anthropicConnection: ProviderConnection = {
      id: "multi-anthropic",
      name: "Multi Anthropic",
      protocol: "anthropic",
      endpoint: "https://api.anthropic.com/v1",
      credential: "ANTHROPIC_API_KEY",
      credentialRevision: "multi-rev-2"
    };
    
    // Save both connections
    await saveGlobalConnection(openaiConnection);
    await saveGlobalConnection(anthropicConnection);
    
    // Verify both are saved
    const openaiSaved = await getGlobalConnection("multi-openai");
    const anthropicSaved = await getGlobalConnection("multi-anthropic");
    
    expect(openaiSaved).toBeDefined();
    expect(anthropicSaved).toBeDefined();
    
    // Verify both appear in global connections
    const globalConns = await globalConnections();
    expect(globalConns.length).toBeGreaterThanOrEqual(2);
    
    const openaiInGlobals = globalConns.find(c => c.id === "multi-openai");
    const anthropicInGlobals = globalConns.find(c => c.id === "multi-anthropic");
    
    expect(openaiInGlobals).toBeDefined();
    expect(anthropicInGlobals).toBeDefined();
  });

  test("Connection removal workflow", async () => {
    // Create a connection to remove
    const connectionToRemove: ProviderConnection = {
      id: "remove-test",
      name: "Connection to Remove",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      credential: "REMOVE_TEST_KEY",
      credentialRevision: "remove-rev-1"
    };
    
    // Save the connection
    await saveGlobalConnection(connectionToRemove);
    
    // Verify it exists
    let savedConn = await getGlobalConnection("remove-test");
    expect(savedConn).toBeDefined();
    
    // Remove the connection
    await removeGlobalConnection("remove-test");
    
    // Verify it's removed
    savedConn = await getGlobalConnection("remove-test");
    expect(savedConn).toBeUndefined();
    
    // Verify it's not in the global connections list
    const globalConns = await globalConnections();
    const removedConn = globalConns.find(c => c.id === "remove-test");
    expect(removedConn).toBeUndefined();
  });
});
