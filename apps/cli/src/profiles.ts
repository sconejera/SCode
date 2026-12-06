import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { 
  evidence, 
  listModels, 
  probeTools, 
  updateCredentialRevision, 
  validateEnvironmentVariableName, 
  validateProfile, 
  createProfileFromConnection,
  type Capability, 
  type ProviderProfile,
  type ProviderConnection,
  type AuthenticationMethod,
  type Auth0Authentication
} from "../../../packages/providers/src/index.ts";
import { getCredential, setCredential, deleteCredential, listCredentials } from "../../../packages/platform/src/credentials.ts";
import { connectionWithPrompt, connectProfile, pickConnectionModel, type ConnectionPrompt } from "./connect.ts";

export const keyService = "SCode.ModelProfiles";
const maxConfig = 1024 * 1024;

// Función auxiliar para obtener el directorio de configuración global
function globalConfigDirectory(): string {
  // Usar SCODE_DATA_DIR si está definido, sino usar el directorio por defecto
  const dataDir = process.env.SCODE_DATA_DIR;
  if (dataDir) {
    return dataDir;
  }
  
  const home = process.env.HOME || process.env.USERPROFILE || ".";
  return join(home, ".scode");
}

// Función para obtener conexiones globales
export async function globalConnections(): Promise<ProviderConnection[]> {
  const directory = globalConfigDirectory();
  const path = join(directory, "connections.json");
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (!file) return [];
  if (!file.isFile() || file.size > maxConfig) throw new Error("connections.json inválido.");
  
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!Array.isArray(value)) throw new Error("connections.json debe contener una lista.");
    // Validar que los elementos son ProviderConnection
    return value.map(item => {
      // Aquí deberíamos validar cada conexión, pero por ahora asumimos que son válidas
      return item as ProviderConnection;
    });
  } catch (error) {
    throw new Error("Error al leer conexiones globales: " + (error as Error).message);
  }
}

// Función para crear perfiles a partir de una conexión
function createProfilesFromConnection(connection: ProviderConnection): ProviderProfile[] {
  // Verificar si la conexión tiene metadatos con modelos descubiertos
  const metadata = connection.metadata || {};
  if (metadata.discoveredModels && Array.isArray(metadata.discoveredModels)) {
    // Crear un perfil para cada modelo descubierto
    return metadata.discoveredModels.map(model => 
      createProfileFromConnection(connection, model as string)
    );
  }
  
  // Si no hay modelos descubiertos, crear un perfil con "catalog" como modelo
  return [createProfileFromConnection(connection, "catalog")];
}

// Función para obtener perfiles globales a partir de conexiones globales
export async function globalProfiles(): Promise<ProviderProfile[]> {
  const connections = await globalConnections();
  const profiles: ProviderProfile[] = [];
  
  for (const connection of connections) {
    try {
      const connectionProfiles = createProfilesFromConnection(connection);
      profiles.push(...connectionProfiles);
    } catch {
      // Si hay error creando perfiles para esta conexión, la ignoramos
      continue;
    }
  }
  
  return profiles;
}
async function replaceGlobalConnections(entries: readonly ProviderConnection[]) {
  const directory = globalConfigDirectory();
  const content = JSON.stringify(entries, null, 2) + "\n";
  if (Buffer.byteLength(content) > maxConfig) throw new Error("La configuración de conexiones supera el tamaño admitido.");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temp = join(directory, ".connections-" + crypto.randomUUID());
  try {
    writeFileSync(temp, content, { flag: "wx", mode: 0o600 });
    renameSync(temp, join(directory, "connections.json"));
  } finally {
    rmSync(temp, { force: true });
  }
}

// Guardar una conexión global
export async function saveGlobalConnection(connection: ProviderConnection): Promise<void> {
  const entries = await globalConnections();
  if (entries.some((entry) => entry.id === connection.id)) {
    await replaceGlobalConnections(entries.map((entry) => entry.id === connection.id ? connection : entry));
  } else {
    await replaceGlobalConnections([...entries, connection]);
  }
}

// Remover una conexión global
export async function removeGlobalConnection(id: string): Promise<void> {
  const entries = await globalConnections();
  const filtered = entries.filter((entry) => entry.id !== id);
  await replaceGlobalConnections(filtered);
}

// Obtener una conexión global específica
export async function getGlobalConnection(id: string): Promise<ProviderConnection | undefined> {
  const connections = await globalConnections();
  return connections.find(conn => conn.id === id);
}

// Función para obtener perfiles locales
export function localProfiles(directory: string): ProviderProfile[] {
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

// Función para listar todas las conexiones disponibles
export async function listAvailableConnections(directory: string): Promise<{
  globalConnections: ProviderConnection[];
  localProfiles: ProviderProfile[];
}> {
  const connections = await globalConnections();
  const profiles = localProfiles(directory);
  return { globalConnections: connections, localProfiles: profiles };
}

// Función para obtener perfiles combinando conexiones globales y perfiles locales
export async function profiles(directory: string): Promise<ProviderProfile[]> {
  // Obtener perfiles locales
  const localProfilesList = localProfiles(directory);
  
  // Obtener perfiles globales
  const globalProfilesList = await globalProfiles();
  
  // Combinamos con perfiles globales (locales tienen precedencia)
  const combined: ProviderProfile[] = [...localProfilesList];
  
  // Agregamos perfiles globales que no estén en locales
  for (const profile of globalProfilesList) {
    // Solo agregamos si no hay un perfil local con el mismo ID
    if (!combined.some(local => local.id === profile.id)) {
      try {
        combined.push(validateProfile(profile));
      } catch {
        // Si hay error en la validación, ignoramos este perfil
      }
    }
  }
  
  // Verificamos IDs únicos
  if (new Set(combined.map((entry) => entry.id)).size !== combined.length) {
    throw new Error("Identificadores de perfil duplicados.");
  }
  
  return combined;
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
  const entries = localProfiles(directory);
  if (entries.some((entry) => entry.id === profile.id)) {
    replaceProfiles(directory, entries.map((entry) => entry.id === profile.id ? profile : entry));
  } else {
    replaceProfiles(directory, [...entries, profile]);
  }
}

export async function selectProfile(directory: string, id: string | undefined) {
  const configured = await profiles(directory);
  if (!id && configured.length === 1) return configured[0]!;
  const profile = configured.find((entry) => entry.id === id);
  if (!profile && id) throw new Error("Perfil '" + id + "' no encontrado.");
  return profile;
}

// Función mejorada para manejar múltiples métodos de autenticación
export async function profileSecret(profile: ProviderProfile): Promise<string | undefined> {
  // Caso 1: Variable de entorno definida
  if (profile.credential) {
    // Validar el nombre de la variable de entorno antes de usarlo
    if (!validateEnvironmentVariableName(profile.credential)) {
      throw new Error("Nombre de variable de entorno inválido en el perfil.");
    }
    
    const configured = process.env[profile.credential];
    if (configured) return configured;
    
    // Preserve access to previously stored credentials; new keys use the OS secret store.
    let stored: string | null | undefined;
    try { 
      stored = await Bun.secrets.get({ service: keyService, name: profile.credential }); 
    } catch { 
      /* Older stores remain readable. */ 
    }
    
    if (stored) return stored;
    
    // Nuevo sistema de almacenamiento seguro
    const platformStored = await getCredential(profile.credential);
    if (platformStored) return platformStored;
  }
  
  // Caso 2: Autenticación Auth0
  if (profile.authentication?.type === "auth0") {
    const auth0Config = profile.authentication as Auth0Authentication;
    // Para Auth0, usamos una clave especial basada en el clientId y domain
    const auth0Key = `AUTH0_${auth0Config.clientId}_${auth0Config.domain.replace(/\./g, "_")}`;
    const configured = process.env[auth0Key];
    if (configured) return configured;
    
    let stored: string | null | undefined;
    try { 
      stored = await Bun.secrets.get({ service: keyService, name: auth0Key }); 
    } catch { 
      /* Older stores remain readable. */ 
    }
    
    if (stored) return stored;
    
    // Nuevo sistema de almacenamiento seguro
    const platformStored = await getCredential(auth0Key);
    if (platformStored) return platformStored;
  }
  
  // Caso 3: Autenticación OAuth2
  if (profile.authentication?.type === "oauth2") {
    // Para OAuth2, usamos una clave basada en el clientId
    const oauthConfig = profile.authentication as AuthenticationMethod & { clientId: string };
    const oauthKey = `OAUTH2_${oauthConfig.clientId}`;
    const configured = process.env[oauthKey];
    if (configured) return configured;
    
    let stored: string | null | undefined;
    try { 
      stored = await Bun.secrets.get({ service: keyService, name: oauthKey }); 
    } catch { 
      /* Older stores remain readable. */ 
    }
    
    if (stored) return stored;
    
    // Nuevo sistema de almacenamiento seguro
    const platformStored = await getCredential(oauthKey);
    if (platformStored) return platformStored;
  }
  
  // Caso 4: Autenticación con API Key directa
  if (profile.authentication?.type === "api-key") {
    const apiKeyConfig = profile.authentication as AuthenticationMethod & { value: string };
    return apiKeyConfig.value;
  }
  
  return undefined;
}

async function requiredProfile(directory: string, id: string | undefined): Promise<ProviderProfile> {
  const profile = await selectProfile(directory, id);
  if (!profile) throw new Error("Selecciona una conexión.");
  return profile;
}

// Función mejorada para remover credenciales gestionadas
async function removeManagedCredential(name: string | undefined, remaining: readonly ProviderProfile[]): Promise<boolean | undefined> {
  if (!name) return undefined;
  
  // Verificar si alguna conexión aún necesita esta credencial
  if (remaining.some((entry) => entry.credential === name)) return undefined;
  
  // Intentar eliminar de Bun.secrets primero
  try { 
    await Bun.secrets.delete({ service: keyService, name }); 
    return true; 
  } catch {
    // Si falla, intentar con el nuevo sistema de almacenamiento
    try {
      await deleteCredential(name);
      return true;
    } catch {
      return false;
    }
  }
}

// Función mejorada para persistir conexiones (globales o locales)
async function persistConnection(
  directory: string, 
  connected: { profile: ProviderProfile; secret?: string }, 
  previous?: ProviderProfile,
  global: boolean = false
) {
  const { profile, secret } = connected;
  
  // Función para persistir en el lugar apropiado
  const persist = () => {
    if (global) {
      // Para conexiones globales, se guarda como ProviderConnection
      const connection: ProviderConnection = {
        id: profile.id,
        name: profile.id, // Usamos el ID como nombre por ahora
        protocol: profile.protocol,
        endpoint: profile.endpoint,
        authentication: profile.authentication!,
        credential: profile.credential,
        credentialRevision: profile.credentialRevision
        // metadata no existe en ProviderProfile, se omite
      };
      
      return saveGlobalConnection(connection);
    } else {
      // Guardar como perfil local
      const entries = localProfiles(directory);
      const current = entries.find((entry) => entry.id === profile.id);
      if (previous && JSON.stringify(previous) !== JSON.stringify(current)) {
        throw new Error("La conexión cambió durante la edición.");
      }
      const next = previous ? entries.map((entry) => entry.id === profile.id ? profile : entry) : [...entries, profile];
      replaceProfiles(directory, next);
      return next;
    }
  };
  
  const name = profile.credential;
  
  // Guardar la credencial secreta si existe
  if (secret !== undefined) {
    if (!name) throw new Error("La conexión no tiene una referencia para su credencial.");
    
    // Intentar guardar en Bun.secrets primero
    try { 
      await Bun.secrets.set({ service: keyService, name, value: secret, persist: "local" }); 
    } catch {
      // Si falla, usar el nuevo sistema de almacenamiento seguro
      try {
        await setCredential(name, secret);
      } catch (error) {
        throw new Error("No se pudo guardar la credencial en el almacén seguro: " + (error as Error).message);
      }
    }
  }
  
  try { 
    await persist(); 
  } catch (error) {
    if (secret !== undefined) await removeManagedCredential(name, []);
    throw error;
  }
  
  // Remover credenciales antiguas si cambiaron
  if (previous?.credential !== name) {
    await removeManagedCredential(previous?.credential, [profile]);
  }
  
  return profile;
}

// Función para crear una conexión global
export async function createGlobalConnection(
  prompt: ConnectionPrompt, 
  signal: AbortSignal, 
  provider?: string
) {
  // Obtenemos todas las conexiones existentes (globales y locales) para evitar duplicados
  const globalConns = await globalConnections();
  const localProfilesList: ProviderProfile[] = []; // En este contexto no tenemos acceso al directorio
  
  const allIds = [
    ...globalConns.map(conn => conn.id),
    ...localProfilesList.map(profile => profile.id)
  ];
  
  const connected = await connectionWithPrompt(
    prompt, 
    allIds,
    signal, 
    { provider, readSecret: profileSecret }
  );
  signal.throwIfAborted();
  
  // Convertimos el perfil en una conexión global
  const connection: ProviderConnection = {
    id: connected.profile.id,
    name: connected.profile.id,
    protocol: connected.profile.protocol,
    endpoint: connected.profile.endpoint,
    authentication: connected.profile.authentication!,
    credential: connected.profile.credential,
    credentialRevision: connected.profile.credentialRevision
  };
  
  await saveGlobalConnection(connection);
  
  // Guardamos la credencial si existe
  if (connected.secret && connected.profile.credential) {
    try {
      await setCredential(connected.profile.credential, connected.secret);
    } catch (error) {
      throw new Error("No se pudo guardar la credencial: " + (error as Error).message);
    }
  }
  
  return connection;
}

// Función para crear un perfil local
export async function createLocalProfile(
  directory: string,
  prompt: ConnectionPrompt, 
  signal: AbortSignal, 
  provider?: string
) {
  // Obtenemos todas las conexiones existentes
  const { connections, profiles: existingProfiles } = {
    connections: await globalConnections(),
    profiles: localProfiles(directory)
  };
  const allIds = [
    ...connections.map(conn => conn.id),
    ...existingProfiles.map(profile => profile.id)
  ];
  
  const connected = await connectionWithPrompt(
    prompt, 
    allIds,
    signal, 
    { provider, readSecret: profileSecret }
  );
  signal.throwIfAborted();
  
  saveProfile(directory, connected.profile);
  
  // Guardamos la credencial si existe
  if (connected.secret && connected.profile.credential) {
    try {
      await setCredential(connected.profile.credential, connected.secret);
    } catch (error) {
      throw new Error("No se pudo guardar la credencial: " + (error as Error).message);
    }
  }
  
  return connected.profile;
}

export async function editConnection(
  directory: string, 
  id: string, 
  prompt: ConnectionPrompt, 
  signal: AbortSignal,
  global: boolean = false
) {
  if (global) {
    // Editar conexión global
    const connection = await getGlobalConnection(id);
    if (!connection) throw new Error("Conexión global '" + id + "' no encontrada.");
    
    // Convertimos a perfil temporalmente para usar connectionWithPrompt
    const tempProfile: ProviderProfile = {
      id: connection.id,
      protocol: connection.protocol,
      endpoint: connection.endpoint,
      model: "catalog",
      maxOutputTokens: 4096,
      credential: connection.credential,
      authentication: connection.authentication,
      credentialRevision: connection.credentialRevision
    };
    
    const connected = await connectionWithPrompt(
      prompt, 
      [], // IDs ya existentes
      signal, 
      { current: tempProfile, readSecret: profileSecret }
    );
    signal.throwIfAborted();
    
    // Convertimos de vuelta a conexión
    const updatedConnection: ProviderConnection = {
      id: connected.profile.id,
      name: connected.profile.id,
      protocol: connected.profile.protocol,
      endpoint: connected.profile.endpoint,
      authentication: connected.profile.authentication!,
      credential: connected.profile.credential,
      credentialRevision: connected.profile.credentialRevision
    };
    
    await saveGlobalConnection(updatedConnection);
    return updatedConnection;
  } else {
    // Editar perfil local
    const current = await requiredProfile(directory, id);
    const connected = await connectionWithPrompt(
      prompt, 
      [], // IDs ya existentes
      signal, 
      { current, readSecret: profileSecret }
    );
    signal.throwIfAborted();
    
    saveProfile(directory, connected.profile);
    
    // Guardamos la credencial si existe y es nueva
    if (connected.secret && connected.profile.credential) {
      try {
        await setCredential(connected.profile.credential, connected.secret);
      } catch (error) {
        throw new Error("No se pudo guardar la credencial: " + (error as Error).message);
      }
    }
    
    return connected.profile;
  }
}

export async function removeConnection(directory: string, id: string, global: boolean = false) {
  if (global) {
    // Remover conexión global
    const connection = await getGlobalConnection(id);
    if (!connection) throw new Error("Conexión global '" + id + "' no encontrada.");
    await removeGlobalConnection(id);
    return { id, credentialRemoved: await removeManagedCredential(connection.credential, []) };
  } else {
    // Remover perfil local
    const profilesList = localProfiles(directory);
    const profile = profilesList.find((entry) => entry.id === id);
    if (!profile) throw new Error("Conexión '" + id + "' no encontrada.");
    const remaining = profilesList.filter((entry) => entry.id !== id);
    replaceProfiles(directory, remaining);
    return { id, credentialRemoved: await removeManagedCredential(profile.credential, remaining) };
  }
}

export async function connectionModels(directory: string, id: string, signal: AbortSignal) {
  const profile = await requiredProfile(directory, id);
  return listModels(profile, await profileSecret(profile), signal);
}

export async function chooseConnectionModel(
  directory: string, 
  id: string, 
  prompt: ConnectionPrompt, 
  signal: AbortSignal
) {
  const profile = await requiredProfile(directory, id);
  return pickConnectionModel(profile, prompt, signal, () => profileSecret(profile), profile.model);
}

// Función para convertir una conexión global en un perfil específico con modelo
export async function convertConnectionToProfile(
  directory: string,
  connectionId: string,
  prompt: ConnectionPrompt,
  signal: AbortSignal
): Promise<ProviderProfile> {
  const connection = await getGlobalConnection(connectionId);
  if (!connection) throw new Error("Conexión global '" + connectionId + "' no encontrada.");
  
  // Convertimos la conexión en un perfil temporal
  const tempProfile: ProviderProfile = {
    id: connection.id,
    protocol: connection.protocol,
    endpoint: connection.endpoint,
    model: "catalog", // Valor por defecto para catálogo
    maxOutputTokens: 4096, // Valor por defecto
    credential: connection.credential,
    authentication: connection.authentication,
    credentialRevision: connection.credentialRevision
  };
  
  // Usamos pickConnectionModel para seleccionar un modelo específico
  const profileWithModel = await pickConnectionModel(
    tempProfile, 
    prompt, 
    signal, 
    () => profileSecret(tempProfile), 
    undefined
  );
  
  // Guardamos como perfil local
  saveProfile(directory, profileWithModel);
  return profileWithModel;
}

export async function profileCommand(directory: string, [action, id, ...extra]: string[], signal: AbortSignal) {
  if (action === "list") {
    const { connections, profiles: localProfilesList } = {
    connections: await globalConnections(),
    profiles: localProfiles(directory)
  };
    return { connections, profiles: localProfilesList };
  }
  
  if (action === "list-global") {
    return await globalConnections();
  }
  
  if (action === "list-local") {
    return localProfiles(directory);
  }
  
  if (action === "connect") {
    if (extra.length && extra[0] === "--global") {
      // Conectar como conexión global
      // Esta parte requeriría una interfaz de prompt específica para conexiones
      throw new Error("Comando no implementado completamente. Use 'scode profile connect-local' o 'scode profile connect-global'.");
    } else if (extra.length) {
      throw new Error("Uso: scode profile connect [--global] [proveedor].");
    }
    
    throw new Error("Comando no implementado completamente. Use 'scode profile connect-local' o 'scode profile connect-global'.");
  }
  
  if (action === "connect-global") {
    // Este comando requeriría acceso al prompt, que no está disponible aquí
    throw new Error("Este comando debe ser llamado desde un contexto con acceso a UI de prompt.");
  }
  
  if (action === "connect-local") {
    // Este comando requeriría acceso al prompt, que no está disponible aquí
    throw new Error("Este comando debe ser llamado desde un contexto con acceso a UI de prompt.");
  }
  
  if (action === "convert") {
    if (!id) throw new Error("Uso: scode profile convert <id-conexion>");
    // Este comando también requeriría acceso al prompt
    throw new Error("Este comando debe ser llamado desde un contexto con acceso a UI de prompt.");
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
  
  if (action === "set-global") {
    if (!id) throw new Error("Uso: scode profile set-global <archivo JSON>.");
    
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
    if (!file.isFile() || file.size > maxConfig) throw new Error("Archivo de conexión inválido.");
    const actual = realpathSync(resolvedPath);
    if (!within(actual)) throw new Error("Path fuera del directorio permitido.");
    
    // Para conexiones globales, esperamos un objeto ProviderConnection
    const connection: ProviderConnection = JSON.parse(readFileSync(actual, "utf8")) as ProviderConnection;
    
    // Validación básica de conexión
    if (!connection.id || !connection.protocol || !connection.endpoint) {
      throw new Error("Archivo de conexión inválido: faltan campos requeridos.");
    }
    
    await saveGlobalConnection(connection);
    return connection;
  }
  
  if (!id) throw new Error("Se requiere ID de perfil para esta acción.");
  
  // Para acciones que requieren un perfil existente
  const profile = await requiredProfile(directory, id);
  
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
      
      // Intentar guardar en Bun.secrets primero
      try {
        await Bun.secrets.set({ service: keyService, name: profile.credential, value, persist: "local" });
      } catch {
        // Si falla, usar el nuevo sistema de almacenamiento seguro
        await setCredential(profile.credential, value);
      }
      
      const updatedProfile = updateCredentialRevision(profile);
      saveProfile(directory, updatedProfile);
      return { id: profile.id, stored: true };
    } finally { bytes.fill(0); }
  }
  
  const secret = await profileSecret(profile);
  if (action === "catalog") return listModels(profile, secret, signal);
  if (action === "probe") {
    const evidenceResult = await probeTools(profile, secret, signal);
    saveProfile(directory, { ...profile, capabilities: { ...profile.capabilities, tools: evidenceResult } });
    return evidenceResult;
  }
  
  throw new Error("Acción de perfil desconocida.");
}
