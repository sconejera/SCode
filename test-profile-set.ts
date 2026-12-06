#!/usr/bin/env bun
/**
 * Script de prueba para el comando `profile set` de SCode CLI
 * 
 * Este script:
 * 1. Crea un directorio temporal para datos de SCode
 * 2. Crea un perfil de prueba válido
 * 3. Ejecuta el comando profile set usando el código de SCode directamente
 * 4. Verifica que el perfil se guarda correctamente
 * 5. Lista los perfiles para confirmar que se guardó
 */

import { mkdtemp, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { profileCommand } from "./apps/cli/src/profiles.ts";

async function main() {
  console.log("🧪 Iniciando prueba del comando profile set...\n");
  
  // 1. Crear un directorio temporal para datos de SCode
  const tempDir = await mkdtemp(join(tmpdir(), "scode-test-"));
  console.log(`📁 Directorio temporal creado: ${tempDir}`);
  
  // Variable para almacenar la ruta del perfil temporal
  let profilePath: string | null = null;
  
  try {
    // 2. Crear un perfil de prueba válido con el formato correcto
    const testProfile = {
      "id": "openai-test-profile",
      "protocol": "openai-chat",
      "endpoint": "https://api.openai.com/v1",
      "model": "gpt-4o-mini",
      "maxOutputTokens": 4096,
      "credential": "OPENAI_API_KEY",
      "chatTokenLimit": "max_tokens",
      "chatUsage": false
    };
    
    // Crear el perfil en el directorio actual para pasar la validación de seguridad
    profilePath = join("./test-profile-temp.json");
    await writeFile(profilePath, JSON.stringify(testProfile, null, 2));
    console.log(`📄 Perfil de prueba creado: ${profilePath}`);
    
    // 3. Ejecutar el comando profile set usando el código de SCode directamente
    console.log("\n💾 Guardando perfil con 'profile set'...");
    const setResult = await profileCommand(tempDir, ["set", profilePath], new AbortController().signal);
    console.log(`✅ Perfil guardado: ${setResult.id} (${setResult.protocol})`);
    
    // 4. Listar los perfiles para confirmar que se guardó
    console.log("\n📋 Listando perfiles...");
    const listResult = await profileCommand(tempDir, ["list"], new AbortController().signal);
    
    if (listResult.length === 1 && listResult[0].id === testProfile.id) {
      console.log(`✅ Perfil encontrado: ${listResult[0].id} (${listResult[0].protocol})`);
      console.log("\n🎉 Prueba completada exitosamente!");
      
      // Mostrar detalles del perfil guardado
      console.log("\n📄 Detalles del perfil guardado:");
      console.log(JSON.stringify(listResult[0], null, 2));
    } else {
      console.error("❌ Error: No se encontró el perfil esperado");
      console.error("Perfiles encontrados:", JSON.stringify(listResult, null, 2));
      process.exit(1);
    }
    
  } catch (error) {
    console.error("❌ Error durante la prueba:", error instanceof Error ? error.message : String(error));
    process.exit(1);
  } finally {
    // Limpiar el archivo temporal si fue creado
    if (profilePath) {
      try {
        await unlink(profilePath);
        console.log(`\n🗑️  Archivo temporal eliminado: ${profilePath}`);
      } catch (err) {
        console.warn(`⚠️  No se pudo eliminar el archivo temporal: ${profilePath}`);
      }
    }
    
    console.log(`\n🗑️  Directorio temporal: ${tempDir} (debe ser eliminado manualmente)`);
  }
}

// Ejecutar el script si se llama directamente
if (import.meta.main) {
  await main();
}