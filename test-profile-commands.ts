#!/usr/bin/env bun
/**
 * Script de prueba para comandos de perfil de SCode CLI
 * Prueba profile set, list, declare y probe usando el código de SCode directamente
 */

import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { profileCommand, profiles } from "./apps/cli/src/profiles";
import type { ProviderProfile } from "./packages/providers/src/profile";

// Crear directorio temporal para datos de SCode
const tempDir = mkdtempSync(join(tmpdir(), "scode-test-"));
console.log("Directorio temporal creado:", tempDir);

try {
  // Crear un perfil de prueba válido
  const testProfile: ProviderProfile = {
    id: "test-profile",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-3.5-turbo",
    credential: "TEST_API_KEY",
    maxOutputTokens: 1000,
    contextTokens: 4000,
    capabilities: {}
  };

  // Guardar perfil en archivo temporal (en el directorio actual para evitar problemas de path)
  const profilePath = join("./test-profile.json");
  writeFileSync(profilePath, JSON.stringify(testProfile, null, 2));

  console.log("=== Probando profile set ===");
  // Probar profile set
  const setResult = await profileCommand(tempDir, ["set", profilePath], AbortSignal.timeout(5000));
  console.log("Resultado de profile set:", setResult);

  console.log("\n=== Probando profile list ===");
  // Probar profile list
  const listResult = await profileCommand(tempDir, ["list"], AbortSignal.timeout(5000));
  console.log("Resultado de profile list:", listResult);

  console.log("\n=== Probando profile declare ===");
  // Probar profile declare
  const declareResult = await profileCommand(tempDir, ["declare", "test-profile", "tools", "streaming"], AbortSignal.timeout(5000));
  console.log("Resultado de profile declare:", declareResult);

  // Verificar que las capacidades se guardaron correctamente
  const updatedProfiles = profiles(tempDir);
  const updatedProfile = updatedProfiles.find(p => p.id === "test-profile");
  console.log("\nPerfil actualizado:", updatedProfile);
  
  if (updatedProfile && updatedProfile.capabilities) {
    console.log("Capacidades declaradas:");
    for (const [cap, evidence] of Object.entries(updatedProfile.capabilities)) {
      console.log(`  ${cap}: ${evidence.status} (${evidence.source})`);
    }
  }

  console.log("\n=== Pruebas completadas ===");
} catch (error) {
  console.error("Error durante las pruebas:", error);
  process.exit(1);
} finally {
  // Limpiar archivos temporales
  try {
    rmSync("./test-profile.json", { force: true });
    rmSync(tempDir, { recursive: true, force: true });
    console.log("Archivos temporales eliminados");
  } catch (err) {
    console.warn("Advertencia: No se pudieron limpiar todos los archivos temporales:", err);
  }
}