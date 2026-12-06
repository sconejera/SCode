import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { evidence, listModels, probeTools, validateEnvironmentVariableName, validateProfile, type Capability, type ProviderProfile } from "../../../packages/providers/src/index.ts";
import { getCredential } from "../../../packages/platform/src/credentials.ts";
import { connectProfile } from "./connect.ts";
import { updateCredentialRevision } from "../../../packages/providers/src/profile.ts";

export const keyService = "SCode.ModelProfiles";
const maxConfig = 1024 * 1024;

export function profiles(directory: string): ProviderProfile[] {
  const path = join(directory, "profiles.json");
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (!file) return [];
  if (!file.isFile() || file.size > maxConfig) throw new Error("profiles.json inválido.");
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(value)) throw new Error("profiles.json debe contener una lista.");
  const entries = value.map(validateProfile);
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) throw new Error("Identificadores de perfil duplicados.");
  return entries;
}

function saveProfile(directory: string, profile: ProviderProfile) {
  const current = profiles(directory).filter((item) => item.id !== profile.id);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temp = join(directory, ".profiles-" + crypto.randomUUID());
  try {
    writeFileSync(temp, JSON.stringify([...current, profile], null, 2) + "\n", { flag: "wx", mode: 0o600 });
    renameSync(temp, join(directory, "profiles.json"));
  } finally {
    rmSync(temp, { force: true });
  }
}

export function selectProfile(directory: string, id: string | undefined) {
  const configured = profiles(directory);
  if (!id && configured.length === 1) return configured[0]!;
  const profile = configured.find((entry) => entry.id === id);
  if (!profile) throw new Error("Elige un perfil configurado con --profile.");
  return profile;
}

export async function profileSecret(profile: ProviderProfile): Promise<string | undefined> {
  if (!profile.credential) return undefined;
  
  // Validar el nombre de la variable de entorno antes de usarlo
  if (!validateEnvironmentVariableName(profile.credential)) {
    throw new Error("Nombre de variable de entorno inválido en el perfil.");
  }
  
  const configured = process.env[profile.credential];
  if (configured) return configured;
  // Preserve access to previously stored credentials; new keys use the OS secret store.
  let stored: string | null | undefined;
  try { stored = await Bun.secrets.get({ service: keyService, name: profile.credential }); } catch { /* Older stores remain readable. */ }
  return stored || await getCredential(profile.credential) || undefined;
}

export async function profileCommand(directory: string, [action, id, ...extra]: string[], signal: AbortSignal) {
  if (action === "list") return profiles(directory);
  if (action === "connect") {
    if (extra.length) throw new Error("Uso: scode profile connect [amazon-bedrock].");
    const connected = await connectProfile(id, profiles(directory).map(item => item.id), signal);
    if (connected.secret !== undefined) {
      await Bun.secrets.set({ service: keyService, name: connected.profile.credential!, value: connected.secret, persist: "local" });
    }
    saveProfile(directory, connected.profile);
    return connected.profile;
  }
  if (action === "set") {
    if (!id) throw new Error("Uso: scode profile set <archivo JSON>.");
    
    // Validación segura del path para prevenir path traversal
    const resolvedPath = join(process.cwd(), id);
    const allowedDir = process.cwd();
    
    // Verificar que el path resuelto esté dentro del directorio permitido
    if (!resolvedPath.startsWith(allowedDir + "/") && resolvedPath !== allowedDir) {
      throw new Error("Path fuera del directorio permitido.");
    }
    
  const file = lstatSync(resolvedPath, { throwIfNoEntry: false });
    if (!file) throw new Error(`Archivo no encontrado: ${resolvedPath}`);
    if (!file.isFile() || file.size > maxConfig) throw new Error("Archivo de perfil inválido.");
    const profile = validateProfile(JSON.parse(readFileSync(resolvedPath, "utf8")));
    saveProfile(directory, profile);
    return profile;
  }
  const profile = selectProfile(directory, id);
  if (action === "declare") {
    const allowed: Capability[] = ["tools", "streaming", "parallelTools", "image", "audio", "video", "document"];
    if (!extra.length || extra.some((value) => !allowed.includes(value as Capability))) throw new Error("Indica capacidades válidas del perfil.");
    const capabilities = { ...profile.capabilities };
    for (const value of extra) capabilities[value as Capability] = evidence(profile, "declared", "Declaración explícita del operador");
    const declared = validateProfile({ ...profile, capabilities });
    saveProfile(directory, declared);
    return declared;
  }
  if (action === "key") {
    if (!profile.credential) throw new Error("El perfil no declara una referencia credential.");
    if (process.stdin.isTTY) throw new Error("Envía la clave por stdin desde un gestor de secretos o usa una variable autorizada.");
    const bytes = new Uint8Array(await Bun.stdin.arrayBuffer());
    if (bytes.byteLength > 8192) throw new Error("Credencial demasiado larga.");
    try {
      const value = new TextDecoder().decode(bytes).trim();
      if (!value || /\s/.test(value)) throw new Error("Credencial vacía o inválida.");
      if (process.env[profile.credential]) throw new Error("Retira la variable del proceso para usar el almacén local.");
      await Bun.secrets.set({ service: keyService, name: profile.credential, value, persist: "local" });
      const updatedProfile = updateCredentialRevision(profile);
      saveProfile(directory, updatedProfile);
      return { id: profile.id, stored: true };
    } finally { bytes.fill(0); }
  }
  const secret = await profileSecret(profile);
  if (action === "catalog") return listModels(profile, secret, signal);
  if (action === "probe") {
    const evidence = await probeTools(profile, secret, signal);
    saveProfile(directory, { ...profile, capabilities: { ...profile.capabilities, tools: evidence } });
    return evidence;
  }
  throw new Error("Acción de perfil desconocida.");
}
