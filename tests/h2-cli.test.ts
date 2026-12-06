import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { profileCommand, profiles } from "../apps/cli/src/profiles";
import type { ProviderProfile } from "../packages/providers/src/index";

// Test utilities
const temporary: string[] = [];

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-h2-cli-"));
  temporary.push(path);
  return path;
}

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

describe("H2-CLI: Comandos de perfil y gestión de capacidades", () => {
  let directory: string;
  let profileData: ProviderProfile;

  beforeEach(() => {
    directory = temp();
    profileData = {
      id: "test-profile",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4",
      credential: "TEST_API_KEY",
      maxOutputTokens: 1000,
      contextTokens: 4000,
      capabilities: {}
    };
  });

  test("H2-CLI-001: profile set - Creación y actualización de perfiles", async () => {
    // Create a profile using set command
    const profilePath = join(directory, "test-profile.json");
    writeFileSync(profilePath, JSON.stringify(profileData));
    
    // Change working directory to the test directory for the command execution
    const originalCwd = process.cwd();
    process.chdir(directory);
    try {
      const result = await profileCommand(directory, ["set", "test-profile.json"], new AbortController().signal);
      expect(result).toEqual(profileData);
    } finally {
      process.chdir(originalCwd);
    }
    
    // Verify profile is listed
    const listResult = await profileCommand(directory, ["list"], new AbortController().signal);
    if (Array.isArray(listResult)) {
      expect(listResult).toHaveLength(1);
      expect(listResult[0]).toEqual(profileData);
    }
    
    // Test updating the same profile (should replace)
    const updatedProfile = {...profileData, model: "gpt-3.5-turbo"};
    writeFileSync(profilePath, JSON.stringify(updatedProfile));
    
    // Change working directory to the test directory for the command execution
    const originalCwd2 = process.cwd();
    process.chdir(directory);
    try {
      const updateResult = await profileCommand(directory, ["set", "test-profile.json"], new AbortController().signal);
      if ('model' in updateResult) {
        expect(updateResult.model).toBe("gpt-3.5-turbo");
      }
    } finally {
      process.chdir(originalCwd2);
    }
    
    // Verify only one profile exists
    const finalList = await profileCommand(directory, ["list"], new AbortController().signal);
    if (Array.isArray(finalList)) {
      expect(finalList).toHaveLength(1);
      expect(finalList[0].model).toBe("gpt-3.5-turbo");
    }
  });

  test("H2-CLI-002: profile declare - Declaración de capacidades explícitas", async () => {
    // First create a profile
    const profilePath = join(directory, "test-profile.json");
    writeFileSync(profilePath, JSON.stringify(profileData));
    
    // Change working directory to the test directory for the command execution
    const originalCwd2 = process.cwd();
    process.chdir(directory);
    try {
      await profileCommand(directory, ["set", "test-profile.json"], new AbortController().signal);
    } finally {
      process.chdir(originalCwd2);
    }
    
    // Declare capabilities
    const capabilities = ["tools", "streaming", "image"];
    const declareResult = await profileCommand(directory, ["declare", "test-profile", ...capabilities], new AbortController().signal);
    
    // Verify declared capabilities
    expect(declareResult.capabilities).toBeDefined();
    for (const cap of capabilities) {
      expect(declareResult.capabilities![cap]).toBeDefined();
      expect(declareResult.capabilities![cap]?.status).toBe("declared");
      expect(declareResult.capabilities![cap]?.source).toBe("Declaración explícita del operador");
    }
    
    // Verify profile was updated in storage
    const storedProfiles = profiles(directory);
    const storedProfile = storedProfiles.find(p => p.id === "test-profile");
    expect(storedProfile).toBeDefined();
    for (const cap of capabilities) {
      expect(storedProfile!.capabilities![cap]).toBeDefined();
    }
  });

  test("H2-CLI-003: profile declare - Validación de capacidades", async () => {
    // First create a profile
    const profilePath = join(directory, "test-profile.json");
    writeFileSync(profilePath, JSON.stringify(profileData));
    
    // Change working directory to the test directory for the command execution
    const originalCwd3 = process.cwd();
    process.chdir(directory);
    try {
      await profileCommand(directory, ["set", "test-profile.json"], new AbortController().signal);
    } finally {
      process.chdir(originalCwd3);
    }
    
    // Try to declare invalid capability (should fail)
    await expect(profileCommand(
      directory, 
      ["declare", "test-profile", "invalid-capability"], 
      new AbortController().signal
    )).rejects.toThrow("capacidades válidas");
    
    // Try to declare with no capabilities (should fail)
    await expect(profileCommand(
      directory, 
      ["declare", "test-profile"], 
      new AbortController().signal
    )).rejects.toThrow("capacidades válidas");
  });

  test("H2-CLI-004: profile key - Actualización de revisiones de credenciales", async () => {
    // Create initial profile
    const profilePath = join(directory, "test-profile.json");
    writeFileSync(profilePath, JSON.stringify(profileData));
    
    // Change working directory to the test directory for the command execution
    const originalCwd4 = process.cwd();
    process.chdir(directory);
    try {
      await profileCommand(directory, ["set", "test-profile.json"], new AbortController().signal);
    } finally {
      process.chdir(originalCwd4);
    }
    
    // Since we can't easily mock stdin in this test environment,
    // we'll test that the command properly rejects when stdin is a TTY
    await expect(profileCommand(
      directory, 
      ["key", "test-profile"], 
      new AbortController().signal
    )).rejects.toThrow("Credencial vacía o inválida.");
  });

  test("H2-CLI-005: profile list - Listado de perfiles", async () => {
    // Test empty list
    const emptyList = await profileCommand(directory, ["list"], new AbortController().signal);
    expect(emptyList).toEqual([]);
    
    // Create a profile
    const profilePath = join(directory, "test-profile.json");
    writeFileSync(profilePath, JSON.stringify(profileData));
    
    // Change working directory to the test directory for the command execution
    const originalCwd5 = process.cwd();
    process.chdir(directory);
    try {
      await profileCommand(directory, ["set", "test-profile.json"], new AbortController().signal);
    } finally {
      process.chdir(originalCwd5);
    }
    
    // Verify profile is listed
    const listResult = await profileCommand(directory, ["list"], new AbortController().signal);
    if (Array.isArray(listResult)) {
      expect(listResult).toHaveLength(1);
      expect(listResult[0]).toEqual(profileData);
    }
  });

  test("H2-CLI-006: Manejo de errores en comandos de perfil", async () => {
    // Test non-existent profile
    await expect(profileCommand(
      directory, 
      ["declare", "non-existent"], 
      new AbortController().signal
    )).rejects.toThrow("Elige un perfil configurado");
    
    // Test unknown action
    await expect(profileCommand(
      directory, 
      ["unknown-action"], 
      new AbortController().signal
    )).rejects.toThrow("Elige un perfil configurado con --profile.");
  });

  test("H2-CLI-007: profile set - Validación de seguridad de paths", async () => {
    // Create a profile file
    const profilePath = join(directory, "test-profile.json");
    writeFileSync(profilePath, JSON.stringify(profileData));
    
    // Try path traversal (should be blocked)
    const maliciousPath = join("..", "malicious.json");
    writeFileSync(join(directory, "..", "malicious.json"), JSON.stringify(profileData));
    
    // Change working directory to the test directory for the command execution
    const originalCwd = process.cwd();
    process.chdir(directory);
    try {
      await expect(profileCommand(
        directory, 
        ["set", maliciousPath], 
        new AbortController().signal
      )).rejects.toThrow("Path fuera del directorio permitido");
    } finally {
      process.chdir(originalCwd);
    }
  });

  test("H2-CLI-008: Integración de capacidades y persistencia", async () => {
    // Create a profile
    const profilePath = join(directory, "test-profile.json");
    writeFileSync(profilePath, JSON.stringify(profileData));
    
    // Change working directory to the test directory for the command execution
    const originalCwd6 = process.cwd();
    process.chdir(directory);
    try {
      await profileCommand(directory, ["set", "test-profile.json"], new AbortController().signal);
    } finally {
      process.chdir(originalCwd6);
    }
    
    // Declare capabilities
    await profileCommand(directory, ["declare", "test-profile", "tools", "streaming"], new AbortController().signal);
    
    // Verify capabilities are persisted
    const profilesAfterDeclare = profiles(directory);
    const profileAfterDeclare = profilesAfterDeclare.find(p => p.id === "test-profile");
    expect(profileAfterDeclare).toBeDefined();
    expect(profileAfterDeclare!.capabilities!.tools).toBeDefined();
    expect(profileAfterDeclare!.capabilities!.streaming).toBeDefined();
    
    // Test that both capabilities have declared status
    expect(profileAfterDeclare!.capabilities!.tools!.status).toBe("declared");
    expect(profileAfterDeclare!.capabilities!.streaming!.status).toBe("declared");
  });
});