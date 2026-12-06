import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { evidence, listModels, probeTools, updateCredentialRevision, validateEnvironmentVariableName, validateProfile, type Capability, type ProviderProfile } from "../../../packages/providers/src/index.ts";
import { getCredential } from "../../../packages/platform/src/credentials.ts";
import { connectionWithPrompt, connectProfile, pickConnectionModel, type ConnectionPrompt } from "./connect.ts";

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

function replaceProfiles(directory: string, entries: readonly ProviderProfile[]) {
  const content = JSON.stringify(entries, null, 2) + "\n";
  if (Buffer.byteLength(content) > maxConfig) throw new Error("La configuración de conexiones supera el tamaño admitido.");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temp = join(directory, ".profiles-" + crypto.randomUUID());
  try {
    writeFileSync(temp, content, { flag: "wx", mode: 0o600 });
    renameSync(temp, join(directory, "profiles.json"));
  } finally {
    rmSync(temp, { force: true });
  }
}

function saveProfile(directory: string, profile: ProviderProfile) {
  const entries = profiles(directory);
  if (entries.some((entry) => entry.id === profile.id)) {
    replaceProfiles(directory, entries.map((entry) => entry.id === profile.id ? profile : entry));
  } else {
    replaceProfiles(directory, [...entries, profile]);
  }
}

export function selectProfile(directory: string, id: string | undefined) {
  const configured = profiles(directory);
  if (!id && configured.length === 1) return configured[0]!;
  const profile = configured.find((entry) => entry.id === id);
  if (!profile && id) throw new Error("Perfil '" + id + "' no encontrado.");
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

function requiredProfile(directory: string, id: string | undefined): ProviderProfile {
  const profile = selectProfile(directory, id);
  if (!profile) throw new Error("Selecciona una conexión.");
  return profile;
}

async function removeManagedCredential(name: string | undefined, remaining: readonly ProviderProfile[]): Promise<boolean | undefined> {
  if (!name || !/^SCODE_API_[a-f0-9]{32}$/i.test(name) || remaining.some((entry) => entry.credential === name)) return undefined;
  try { await Bun.secrets.delete({ service: keyService, name }); return true; }
  catch { return false; }
}

async function persistConnection(directory: string, connected: { profile: ProviderProfile; secret?: string }, previous?: ProviderProfile) {
  const { profile, secret } = connected;
  const persist = () => {
    const entries = profiles(directory);
    const current = entries.find((entry) => entry.id === profile.id);
    if (JSON.stringify(previous) !== JSON.stringify(current)) throw new Error("La conexión cambió durante la edición.");
    const next = previous ? entries.map((entry) => entry.id === profile.id ? profile : entry) : [...entries, profile];
    replaceProfiles(directory, next);
    return next;
  };
  const name = profile.credential;
  if (secret !== undefined) {
    if (!name) throw new Error("La conexión no tiene una referencia para su credencial.");
    try { await Bun.secrets.set({ service: keyService, name, value: secret, persist: "local" }); }
    catch { throw new Error("El almacén de credenciales del sistema no pudo guardar la API Key."); }
  }
  let entries: ProviderProfile[];
  try { entries = persist(); }
  catch (error) {
    if (secret !== undefined) await removeManagedCredential(name, []);
    throw error;
  }
  if (previous?.credential !== name) await removeManagedCredential(previous?.credential, entries);
  return profile;
}

export async function createConnection(directory: string, prompt: ConnectionPrompt, signal: AbortSignal, provider?: string) {
  const connected = await connectionWithPrompt(prompt, profiles(directory).map((entry) => entry.id), signal, { provider, readSecret: profileSecret });
  signal.throwIfAborted();
  return persistConnection(directory, connected);
}

export async function editConnection(directory: string, id: string, prompt: ConnectionPrompt, signal: AbortSignal) {
  const current = requiredProfile(directory, id);
  const connected = await connectionWithPrompt(prompt, profiles(directory).map((entry) => entry.id), signal, { current, readSecret: profileSecret });
  signal.throwIfAborted();
  return persistConnection(directory, connected, current);
}

export async function removeConnection(directory: string, id: string) {
  const entries = profiles(directory);
  const profile = entries.find((entry) => entry.id === id);
  if (!profile) throw new Error("Conexión '" + id + "' no encontrada.");
  const remaining = entries.filter((entry) => entry.id !== id);
  replaceProfiles(directory, remaining);
  return { id, credentialRemoved: await removeManagedCredential(profile.credential, remaining) };
}

export async function connectionModels(directory: string, id: string, signal: AbortSignal) {
  const profile = requiredProfile(directory, id);
  return listModels(profile, await profileSecret(profile), signal);
}

export async function chooseConnectionModel(directory: string, id: string, prompt: ConnectionPrompt, signal: AbortSignal) {
  const profile = requiredProfile(directory, id);
  return pickConnectionModel(profile, prompt, signal, () => profileSecret(profile), profile.model);
}

export async function profileCommand(directory: string, [action, id, ...extra]: string[], signal: AbortSignal) {
  if (action === "list") return profiles(directory);
  if (action === "connect") {
    if (extra.length) throw new Error("Uso: scode profile connect [proveedor].");
    const connected = await connectProfile(id, profiles(directory).map(item => item.id), signal);
    return persistConnection(directory, connected);
  }
  if (action === "set") {
    if (!id) throw new Error("Uso: scode profile set <archivo JSON>.");
    
    // Validación segura del path para prevenir path traversal
    const allowedDir = realpathSync(process.cwd());
    const resolvedPath = resolve(allowedDir, id);
    const within = (path: string) => {
      const rel = relative(allowedDir, path);
      return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
    };
    
    // Verificar que el path resuelto esté dentro del directorio permitido
    if (!within(resolvedPath)) {
      throw new Error("Path fuera del directorio permitido.");
    }
    
    const file = lstatSync(resolvedPath, { throwIfNoEntry: false });
    if (!file) throw new Error(`Archivo no encontrado: ${resolvedPath}`);
    if (!file.isFile() || file.size > maxConfig) throw new Error("Archivo de perfil inválido.");
    const actual = realpathSync(resolvedPath);
    if (!within(actual)) throw new Error("Path fuera del directorio permitido.");
    const profile = validateProfile(JSON.parse(readFileSync(actual, "utf8")));
    saveProfile(directory, profile);
    return profile;
  }
  const profile = requiredProfile(directory, id);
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
