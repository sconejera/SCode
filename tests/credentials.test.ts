import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderProfile } from "../packages/providers/src/profile";
import { validateProfile, updateCredentialRevision, evidence, hasCapability } from "../packages/providers/src/profile";
import { openState } from "../packages/storage/src/workspaces";

const temporary: string[] = [];

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-h2-cred-"));
  temporary.push(path);
  return path;
}

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

test("H2-CREDENTIALS: persistencia segura de credenciales con revisión", () => {
  const directory = temp();
  const store = openState(directory);
  
  try {
    // Register workspace
    const root = join(directory, "test-project");
    require("node:fs").mkdirSync(root, { recursive: true });
    const workspace = store.register(root);
    
    // Create profile with credential
    const profile: ProviderProfile = {
      id: "secure-profile",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4",
      credential: "OPENAI_API_KEY",
      maxOutputTokens: 1024,
      credentialRevision: "initial-revision-id"
    };
    
    const validated = validateProfile(profile);
    expect(validated.credential).toBe("OPENAI_API_KEY");
    expect(validated.credentialRevision).toBe("initial-revision-id");
    
    // Update credential revision (simulating credential change)
    const updated = updateCredentialRevision(validated);
    expect(updated.credential).toBe("OPENAI_API_KEY");
    expect(updated.credentialRevision).not.toBe("initial-revision-id");
    expect(updated.credentialRevision).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    
    // Capability evidence should be cleared after revision update
    expect(updated.capabilities).toEqual({});
  } finally {
    store.close();
  }
});

test("H2-CREDENTIALS: validación de nombres de variables de entorno", () => {
  // Valid credential names
  const validProfiles: ProviderProfile[] = [
    {
      id: "valid-1",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4",
      credential: "VALID_KEY_NAME",
      maxOutputTokens: 128
    },
    {
      id: "valid-2",
      protocol: "anthropic",
      endpoint: "https://api.anthropic.com/v1",
      model: "claude-2",
      credential: "another_valid_key_123",
      maxOutputTokens: 128
    }
  ];

  for (const profile of validProfiles) {
    expect(() => validateProfile(profile)).not.toThrow();
  }
  
  // Invalid credential names
  const invalidCredentials = [
    "invalid-key!",  // Special characters
    "123invalid",    // Starts with number
    "invalid-key-",  // Ends with hyphen
    "",              // Empty string
    "very-long-name-over-255-characters-".repeat(10) // Too long
  ];
  
  for (const invalidCredential of invalidCredentials) {
    expect(() => validateProfile({
      id: "test-invalid",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4",
      credential: invalidCredential,
      maxOutputTokens: 128
    })).toThrow("referencia de entorno válida");
  }
  
  // Reserved words (should be rejected)
  expect(() => validateProfile({
    id: "test-reserved",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4",
    credential: "function", // Reserved JavaScript word
    maxOutputTokens: 128
  })).toThrow("referencia de entorno válida");
});

test("H2-CREDENTIALS: verificación de capacidades con credenciales", () => {
  const baseProfile: ProviderProfile = {
    id: "capability-test",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4",
    credential: "OPENAI_API_KEY",
    maxOutputTokens: 1024
  };

  // Add capability evidence
  const profileWithEvidence = validateProfile({
    ...baseProfile,
    capabilities: {
      tools: evidence(baseProfile, "observed", "Test observation")
    }
  });
  
  expect(hasCapability(profileWithEvidence, "tools")).toBe(true);
  
  // Changing credential should invalidate capability evidence
  const changedCredentialProfile = validateProfile({
    ...baseProfile,
    credential: "DIFFERENT_API_KEY",
    capabilities: profileWithEvidence.capabilities
  });
  
  expect(hasCapability(changedCredentialProfile, "tools")).toBe(false);
});