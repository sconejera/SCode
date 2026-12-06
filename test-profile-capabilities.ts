// Prueba de funcionalidades de perfiles y capacidades
import { evidence, hasCapability, profileFingerprint, updateCredentialRevision, type ProviderProfile } from "../packages/providers/src/profile.ts";
import { probeTools } from "../packages/providers/src/index.ts";

// Crear un perfil de prueba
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

console.log("Perfil de prueba creado:", testProfile);

// Probar la función de huella digital
const fingerprint = profileFingerprint(testProfile);
console.log("Huella digital del perfil:", fingerprint);

// Probar la declaración de capacidades
const capabilityEvidence = evidence(testProfile, "declared", "Declaración explícita del operador");
console.log("Evidencia de capacidad:", capabilityEvidence);

// Actualizar revisión de credencial
const updatedProfile = updateCredentialRevision(testProfile);
console.log("Perfil con nueva revisión de credencial:", updatedProfile);

// Verificar capacidades
const hasTools = hasCapability(testProfile, "tools");
console.log("¿El perfil tiene capacidad para tools?", hasTools);

// Para probar probeTools necesitaríamos un adaptador real y credenciales válidas
// Esta prueba se realizaría en un entorno real con acceso a un proveedor LLM

export {};