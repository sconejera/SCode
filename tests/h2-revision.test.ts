import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { updateCredentialRevision } from "../packages/providers/src/profile.ts";
import type { ProviderProfile } from "../packages/providers/src/index.ts";

// Test utilities
const temporary: string[] = [];

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-h2-revision-"));
  temporary.push(path);
  return path;
}

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

describe("H2-REVISION: Actualización de revisiones de credenciales", () => {
  test("H2-REVISION-001: updateCredentialRevision - Generación de nueva revisión", () => {
    const profile: ProviderProfile = {
      id: "revision-test",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4",
      credential: "TEST_API_KEY",
      maxOutputTokens: 1000,
      contextTokens: 4000,
      capabilities: {
        tools: {
          status: "observed",
          source: "Previous probe",
          checkedAt: new Date().toISOString(),
          fingerprint: "old-fingerprint"
        }
      }
    };

    const updatedProfile = updateCredentialRevision(profile);
    
    // Verify revision was updated
    expect(updatedProfile.credentialRevision).toBeDefined();
    expect(typeof updatedProfile.credentialRevision).toBe("string");
    expect(updatedProfile.credentialRevision).not.toBe(profile.credentialRevision);
    
    // UUID v4 format check (8-4-4-4-12 hex pattern)
    expect(updatedProfile.credentialRevision).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    
    // Verify capabilities were cleared
    expect(updatedProfile.capabilities).toEqual({});
    
    // Verify other properties remained unchanged
    expect(updatedProfile.id).toBe(profile.id);
    expect(updatedProfile.protocol).toBe(profile.protocol);
    expect(updatedProfile.endpoint).toBe(profile.endpoint);
    expect(updatedProfile.model).toBe(profile.model);
    expect(updatedProfile.credential).toBe(profile.credential);
    expect(updatedProfile.maxOutputTokens).toBe(profile.maxOutputTokens);
    expect(updatedProfile.contextTokens).toBe(profile.contextTokens);
  });

  test("H2-REVISION-002: updateCredentialRevision - Perfil sin credencial", () => {
    const profile: ProviderProfile = {
      id: "no-cred-test",
      protocol: "ollama",
      endpoint: "http://localhost:11434",
      model: "llama2",
      credential: undefined,
      maxOutputTokens: 1000,
      capabilities: {
        tools: {
          status: "declared",
          source: "Manual declaration",
          checkedAt: new Date().toISOString(),
          fingerprint: "old-fingerprint"
        }
      }
    };

    const updatedProfile = updateCredentialRevision(profile);
    
    // Verify revision was still updated
    expect(updatedProfile.credentialRevision).toBeDefined();
    expect(typeof updatedProfile.credentialRevision).toBe("string");
    
    // Verify capabilities were cleared
    expect(updatedProfile.capabilities).toEqual({});
    
    // Verify other properties remained unchanged
    expect(updatedProfile.id).toBe(profile.id);
    expect(updatedProfile.protocol).toBe(profile.protocol);
    expect(updatedProfile.endpoint).toBe(profile.endpoint);
    expect(updatedProfile.model).toBe(profile.model);
    expect(updatedProfile.credential).toBe(profile.credential);
    expect(updatedProfile.maxOutputTokens).toBe(profile.maxOutputTokens);
  });

  test("H2-REVISION-003: updateCredentialRevision - Múltiples llamadas generan revisiones diferentes", () => {
    const profile: ProviderProfile = {
      id: "multi-revision-test",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4",
      credential: "TEST_API_KEY",
      maxOutputTokens: 1000
    };

    const updatedProfile1 = updateCredentialRevision(profile);
    const updatedProfile2 = updateCredentialRevision(profile); // Same input profile
    
    // Both should have revisions
    expect(updatedProfile1.credentialRevision).toBeDefined();
    expect(updatedProfile2.credentialRevision).toBeDefined();
    
    // But they should be different from each other
    expect(updatedProfile1.credentialRevision).not.toBe(updatedProfile2.credentialRevision);
    
    // And both should be different from the original (undefined)
    expect(updatedProfile1.credentialRevision).not.toBe(profile.credentialRevision);
    expect(updatedProfile2.credentialRevision).not.toBe(profile.credentialRevision);
  });
});