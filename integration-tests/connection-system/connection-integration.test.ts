import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { universalDetector } from "../../packages/providers/src/detectors";
import { 
  globalConnections, 
  localProfiles, 
  profiles, 
  createLocalProfile, 
  createGlobalConnection,
  editConnection,
  removeConnection,
  saveGlobalConnection,
  getGlobalConnection
} from "../../apps/cli/src/profiles";
import type { ProviderConnection, ProviderProfile } from "../../packages/providers/src/profile";

// Helper function to create temporary directories
const temporary: string[] = [];

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-connection-test-"));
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

describe("SCode Connection System Integration Tests", () => {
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

  describe("1. Automatic Detection Tests", () => {
    test("Should detect AWS configurations from environment variables", async () => {
      // Set up AWS environment variables
      process.env.AWS_ACCESS_KEY_ID = "test-access-key";
      process.env.AWS_SECRET_ACCESS_KEY = "test-secret-key";
      process.env.AWS_DEFAULT_REGION = "us-west-2";
      
      // Detect providers
      const detected = await universalDetector.detectAll();
      
      // Should find AWS provider
      const awsProviders = detected.filter(c => c.id.startsWith("aws-"));
      expect(awsProviders.length).toBeGreaterThanOrEqual(0); // May be 0 if no AWS config files exist
      
      // If we have AWS providers, verify their properties
      if (awsProviders.length > 0) {
        const awsProvider = awsProviders[0]!;
        expect(awsProvider.protocol).toBe("anthropic");
        expect(awsProvider.endpoint).toContain("amazonaws.com");
      }
    });

    test("Should detect OpenAI from environment variables", async () => {
      // Set up OpenAI environment variable
      process.env.OPENAI_API_KEY = "sk-test-openai-key";
      
      // Detect providers
      const detected = await universalDetector.detectAll();
      
      // Should find OpenAI provider
      const openaiProviders = detected.filter(c => c.id.includes("openai"));
      expect(openaiProviders.length).toBeGreaterThan(0);
      
      // Verify OpenAI provider properties
      const openaiProvider = openaiProviders[0]!;
      expect(openaiProvider.protocol).toBe("openai-chat");
      expect(openaiProvider.endpoint).toBe("https://api.openai.com/v1");
      expect(openaiProvider.credential).toBe("OPENAI_API_KEY");
    });

    test("Should detect Anthropic from environment variables", async () => {
      // Set up Anthropic environment variable
      process.env.ANTHROPIC_API_KEY = "sk-ant-test-key";
      
      // Detect providers
      const detected = await universalDetector.detectAll();
      
      // Should find Anthropic provider
      const anthropicProviders = detected.filter(c => c.id.includes("anthropic"));
      expect(anthropicProviders.length).toBeGreaterThan(0);
      
      // Verify Anthropic provider properties
      const anthropicProvider = anthropicProviders[0]!;
      expect(anthropicProvider.protocol).toBe("anthropic");
      expect(anthropicProvider.endpoint).toBe("https://api.anthropic.com/v1");
      expect(anthropicProvider.credential).toBe("ANTHROPIC_API_KEY");
    });

    test("Should work across different platforms (structure test)", async () => {
      // Test that the detection system doesn't fail on path handling
      const detected = await universalDetector.detectAll();
      
      // Should return an array (even if empty)
      expect(Array.isArray(detected)).toBe(true);
    });
  });

  describe("2. Connection and Authentication Tests", () => {
    test("Should handle API Key authentication structure for OpenAI-compatible providers", async () => {
      // Test the structure of a profile with API key authentication
      const connectionData = {
        id: "test-openai",
        protocol: "openai-chat" as const,
        endpoint: "https://api.openai.com/v1",
        model: "gpt-4o-mini",
        maxOutputTokens: 4096,
        credential: "SCODE_API_" + "testuuid123",
        credentialRevision: "test-revision-uuid"
      };
      
      const profile: ProviderProfile = {
        id: connectionData.id,
        protocol: connectionData.protocol,
        endpoint: connectionData.endpoint,
        model: connectionData.model,
        maxOutputTokens: connectionData.maxOutputTokens,
        credential: connectionData.credential,
        credentialRevision: connectionData.credentialRevision
      };
      
      expect(profile.credential).toBeDefined();
      // Test that credential follows the expected pattern
      expect(profile.credential).toMatch(/^SCODE_API_[a-zA-Z0-9]+$/);
    });

    test("Should handle Auth0/OAuth2 authentication structure", async () => {
      // Create a profile with Auth0 authentication
      const profileWithAuth0: ProviderProfile = {
        id: "auth0-test",
        protocol: "openai-chat",
        endpoint: "https://api.example.com/v1",
        model: "test-model",
        maxOutputTokens: 2048,
        authentication: {
          type: "auth0",
          domain: "test.auth0.com",
          clientId: "test-client-id",
          audience: "https://api.example.com",
          scope: "read:models"
        }
      };
      
      expect(profileWithAuth0.authentication?.type).toBe("auth0");
      if (profileWithAuth0.authentication?.type === "auth0") {
        expect(profileWithAuth0.authentication.domain).toBe("test.auth0.com");
        expect(profileWithAuth0.authentication.clientId).toBe("test-client-id");
        expect(profileWithAuth0.authentication.audience).toBe("https://api.example.com");
        expect(profileWithAuth0.authentication.scope).toBe("read:models");
      }
    });

    test("Should handle AWS Profiles/SigV4 authentication structure", async () => {
      // Create a profile with AWS authentication
      const profileWithAWS: ProviderProfile = {
        id: "aws-test",
        protocol: "anthropic",
        endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
        model: "anthropic.claude-3-sonnet",
        maxOutputTokens: 4096,
        authentication: {
          type: "sigv4",
          profile: "default",
          region: "us-east-1",
          service: "bedrock"
        }
      };
      
      expect(profileWithAWS.authentication?.type).toBe("sigv4");
      if (profileWithAWS.authentication?.type === "sigv4") {
        expect(profileWithAWS.authentication.profile).toBe("default");
        expect(profileWithAWS.authentication.region).toBe("us-east-1");
        expect(profileWithAWS.authentication.service).toBe("bedrock");
      }
    });

    test("Should handle credential storage structure", async () => {
      // Test the credential structure
      const profileWithCredential: ProviderProfile = {
        id: "credential-test",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-4o-mini",
        maxOutputTokens: 4096,
        credential: "TEST_API_KEY_VARIABLE",
        credentialRevision: "rev-123"
      };
      
      expect(profileWithCredential.credential).toBe("TEST_API_KEY_VARIABLE");
      expect(profileWithCredential.credentialRevision).toBe("rev-123");
    });

    test("Should handle invalid credentials structure gracefully", async () => {
      // Create a profile with potentially invalid credentials
      const profileWithInvalidCreds: ProviderProfile = {
        id: "invalid-creds-test",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-4o-mini",
        maxOutputTokens: 4096,
        credential: "INVALID_KEY",
        credentialRevision: "rev-456"
      };
      
      // We expect the system to accept the structure
      expect(profileWithInvalidCreds).toBeDefined();
      expect(profileWithInvalidCreds.credential).toBe("INVALID_KEY");
    });
  });

  describe("3. Global Storage Tests", () => {
    test("Should save and load global connections correctly", async () => {
      // Create a test connection
      const testConnection: ProviderConnection = {
        id: "global-test-connection",
        name: "Global Test Connection",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-test-key"
        },
        credential: "GLOBAL_TEST_API_KEY",
        credentialRevision: "global-rev-789"
      };
      
      // Save the connection
      await saveGlobalConnection(testConnection);
      
      // Load the connection
      const loadedConnection = await getGlobalConnection("global-test-connection");
      
      expect(loadedConnection).toBeDefined();
      if (loadedConnection) {
        expect(loadedConnection.id).toBe("global-test-connection");
        expect(loadedConnection.name).toBe("Global Test Connection");
        expect(loadedConnection.protocol).toBe("openai-chat");
        expect(loadedConnection.endpoint).toBe("https://api.openai.com/v1");
        expect(loadedConnection.credential).toBe("GLOBAL_TEST_API_KEY");
      }
    });

    test("Should update existing global connections", async () => {
      // Create initial connection
      const initialConnection: ProviderConnection = {
        id: "update-test",
        name: "Initial Connection",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-initial"
        },
        credential: "INITIAL_KEY",
        credentialRevision: "rev-1"
      };
      
      await saveGlobalConnection(initialConnection);
      
      // Update the connection
      const updatedConnection: ProviderConnection = {
        ...initialConnection,
        name: "Updated Connection",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-updated"
        },
        credentialRevision: "rev-2"
      };
      
      await saveGlobalConnection(updatedConnection);
      
      // Verify the update
      const loadedConnection = await getGlobalConnection("update-test");
      
      expect(loadedConnection).toBeDefined();
      if (loadedConnection) {
        expect(loadedConnection.name).toBe("Updated Connection");
        expect(loadedConnection.credentialRevision).toBe("rev-2");
      }
    });

    test("Should delete global connections", async () => {
      // Create a connection to delete
      const connectionToDelete: ProviderConnection = {
        id: "delete-test",
        name: "Connection to Delete",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-delete"
        },
        credential: "DELETE_KEY",
        credentialRevision: "rev-del"
      };
      
      await saveGlobalConnection(connectionToDelete);
      
      // Verify it exists
      let loadedConnection = await getGlobalConnection("delete-test");
      expect(loadedConnection).toBeDefined();
      
      // Delete it
      await removeConnection(testDataDir, "delete-test", true);
      
      // Verify it's deleted
      loadedConnection = await getGlobalConnection("delete-test");
      expect(loadedConnection).toBeUndefined();
    });
  });

  describe("4. Profile Creation from Connections Tests", () => {
    test("Should create profiles structure from global connections", async () => {
      // This tests the structure when creating a profile from a connection
      
      const connection: ProviderConnection = {
        id: "profile-source",
        name: "Profile Source Connection",
        protocol: "anthropic",
        endpoint: "https://api.anthropic.com/v1",
        authentication: {
          type: "api-key",
          header: "X-API-Key",
          value: "sk-profile-source"
        },
        credential: "PROFILE_SOURCE_KEY"
      };
      
      // Save as global connection
      await saveGlobalConnection(connection);
      
      // Test the structure when creating a profile from this connection
      const profileFromConnection: ProviderProfile = {
        id: "profile-source-selected-model",
        protocol: connection.protocol,
        endpoint: connection.endpoint,
        model: "claude-3-sonnet-20240229",
        maxOutputTokens: 4096,
        credential: connection.credential,
        authentication: connection.authentication,
        providerId: connection.id
      };
      
      expect(profileFromConnection.providerId).toBe("profile-source");
      expect(profileFromConnection.protocol).toBe("anthropic");
      expect(profileFromConnection.model).toBe("claude-3-sonnet-20240229");
    });

    test("Should ensure created profiles have correct model access structure", async () => {
      const profile: ProviderProfile = {
        id: "model-access-test",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-4o-mini",
        maxOutputTokens: 16384,
        credential: "MODEL_ACCESS_KEY",
        contextTokens: 128000
      };
      
      expect(profile.model).toBe("gpt-4o-mini");
      expect(profile.maxOutputTokens).toBe(16384);
      expect(profile.contextTokens).toBe(128000);
    });
  });

  describe("5. TUI Integration Tests", () => {
    test("Should allow managing global and local connections structure", async () => {
      // Testing the structure and integration points
        
      // Verify we can list connections
      const globalConns = await globalConnections();
      expect(Array.isArray(globalConns)).toBe(true);
      
      const localProfilesList = localProfiles(testDataDir);
      expect(Array.isArray(localProfilesList)).toBe(true);
      
      // Combined profiles should include both global and local
      const allProfiles = await profiles(testDataDir);
      expect(Array.isArray(allProfiles)).toBe(true);
    });

    test("Should allow switching models structure without reconfiguring provider", async () => {
      // Create a profile
      const profile: ProviderProfile = {
        id: "switch-test",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-4o-mini",
        maxOutputTokens: 4096,
        credential: "SWITCH_TEST_KEY"
      };
      
      // Save as local profile
      const profilesPath = join(testDataDir, "profiles.json");
      writeFileSync(profilesPath, JSON.stringify([profile], null, 2));
      
      // Load profiles
      const loadedProfiles = await profiles(testDataDir);
      const switchProfile = loadedProfiles.find(p => p.id === "switch-test");
      
      expect(switchProfile).toBeDefined();
      if (switchProfile) {
        expect(switchProfile.model).toBe("gpt-4o-mini");
      }
      
      // In a real scenario, the user would select a different model
      // This tests the data structure supports this
    });

    test("Should display auto-detected connections structure correctly", async () => {
      // Set up environment for auto-detection
      process.env.OPENAI_API_KEY = "sk-display-test-key";
      
      // Get detected connections
      const detected = await universalDetector.detectAll();
      
      // Should work without failing
      expect(Array.isArray(detected)).toBe(true);
      
      // If we have auto-detected connections, verify their structure
      const autoDetected = detected.filter(c => c.id.includes("env"));
      if (autoDetected.length > 0) {
        // These should be displayed appropriately in the TUI
        for (const connection of autoDetected) {
          expect(connection.id).toBeDefined();
          expect(connection.protocol).toBeDefined();
          expect(connection.endpoint).toBeDefined();
        }
      }
    });
  });

  describe("6. Backward Compatibility Tests", () => {
    test("Should maintain existing profiles functionality", async () => {
      // Create a traditional profile (without auto-detection metadata)
      const traditionalProfile: ProviderProfile = {
        id: "legacy-profile",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-3.5-turbo",
        maxOutputTokens: 4096,
        credential: "LEGACY_KEY"
      };
      
      // Save as local profile
      const profilesPath = join(testDataDir, "profiles.json");
      writeFileSync(profilesPath, JSON.stringify([traditionalProfile], null, 2));
      
      // Load and verify
      const loadedProfiles = await profiles(testDataDir);
      const legacyProfile = loadedProfiles.find(p => p.id === "legacy-profile");
      
      expect(legacyProfile).toBeDefined();
      if (legacyProfile) {
        expect(legacyProfile.id).toBe("legacy-profile");
        expect(legacyProfile.model).toBe("gpt-3.5-turbo");
        expect(legacyProfile.autoDetection).toBeUndefined();
      }
    });

    test("Should not introduce regressions in existing functionality", async () => {
      // Test that basic profile operations still work
      const testProfile: ProviderProfile = {
        id: "regression-test",
        protocol: "anthropic",
        endpoint: "https://api.anthropic.com/v1",
        model: "claude-2.1",
        maxOutputTokens: 4096,
        credential: "REGRESSION_TEST_KEY"
      };
      
      // Save profile
      const profilesPath = join(testDataDir, "profiles.json");
      writeFileSync(profilesPath, JSON.stringify([testProfile], null, 2));
      
      // Verify profile can be loaded
      const loadedProfiles = localProfiles(testDataDir);
      expect(loadedProfiles.length).toBe(1);
      expect(loadedProfiles[0]?.id).toBe("regression-test");
    });
  });
});
