import { dataDirectory } from "./data-dir";
import { promises as fs } from "fs";
import * as os from "os";

// Tipos para las conexiones de proveedores
export interface ProviderConnection {
  id: string;
  name: string;
  provider: string;
  apiKey?: string;
  accessToken?: string;
  refreshToken?: string;
  endpoint?: string;
  region?: string;
  profile?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

// Interfaz para la configuración global
export interface GlobalConfig {
  version: number;
  connections: Record<string, ProviderConnection>;
  // Espacio para otras configuraciones globales futuras
  preferences?: Record<string, any>;
  lastUpdated: Date;
}

// Constantes
const CONFIG_FILENAME = "global-config.json";
const CONFIG_VERSION = 1;

/**
 * Obtiene la ruta al archivo de configuración global
 * @returns Ruta completa al archivo de configuración
 */
function getConfigFilePath(): string {
  return `${dataDirectory()}/${CONFIG_FILENAME}`;
}

/**
 * Crea una configuración global predeterminada
 * @returns Nueva instancia de GlobalConfig
 */
function createDefaultConfig(): GlobalConfig {
  return {
    version: CONFIG_VERSION,
    connections: {},
    preferences: {},
    lastUpdated: new Date()
  };
}

/**
 * Carga la configuración global desde el almacenamiento
 * @returns La configuración global o una nueva si no existe
 */
export async function loadGlobalConfig(): Promise<GlobalConfig> {
  try {
    const configPath = getConfigFilePath();
    await fs.access(configPath);
    const data = await fs.readFile(configPath, "utf-8");
    const parsed = JSON.parse(data);
    
    // Convertir fechas desde strings
    const config: GlobalConfig = {
      ...parsed,
      lastUpdated: new Date(parsed.lastUpdated),
      connections: {}
    };
    
    // Convertir fechas en conexiones
    for (const [id, connectionData] of Object.entries(parsed.connections)) {
      config.connections[id] = {
        ...connectionData as ProviderConnection,
        createdAt: new Date((connectionData as ProviderConnection).createdAt),
        updatedAt: new Date((connectionData as ProviderConnection).updatedAt)
      };
    }
    
    return config;
  } catch (error) {
    // Si el archivo no existe o hay un error, retornar configuración predeterminada
    return createDefaultConfig();
  }
}

/**
 * Guarda la configuración global en el almacenamiento
 * @param config - La configuración a guardar
 */
export async function saveGlobalConfig(config: GlobalConfig): Promise<void> {
  // Actualizar timestamp
  config.lastUpdated = new Date();
  
  // Crear directorio si no existe
  const dirPath = dataDirectory();
  await fs.mkdir(dirPath, { recursive: true });
  
  // Guardar archivo con permisos restringidos
  const configPath = getConfigFilePath();
  const data = JSON.stringify(config, null, 2);
  await fs.writeFile(configPath, data, { mode: 0o600 });
}

/**
 * Añade o actualiza una conexión de proveedor
 * @param connection - La conexión a añadir o actualizar
 */
export async function upsertConnection(connection: ProviderConnection): Promise<void> {
  const config = await loadGlobalConfig();
  
  // Actualizar timestamps
  const now = new Date();
  if (!config.connections[connection.id]) {
    connection.createdAt = now;
  }
  connection.updatedAt = now;
  
  config.connections[connection.id] = connection;
  await saveGlobalConfig(config);
}

/**
 * Remueve una conexión de proveedor por ID
 * @param id - ID de la conexión a remover
 */
export async function removeConnection(id: string): Promise<void> {
  const config = await loadGlobalConfig();
  delete config.connections[id];
  await saveGlobalConfig(config);
}

/**
 * Obtiene una conexión de proveedor por ID
 * @param id - ID de la conexión a obtener
 * @returns La conexión encontrada o null si no existe
 */
export async function getConnection(id: string): Promise<ProviderConnection | null> {
  const config = await loadGlobalConfig();
  return config.connections[id] || null;
}

/**
 * Lista todas las conexiones de proveedor
 * @returns Array de todas las conexiones
 */
export async function listConnections(): Promise<ProviderConnection[]> {
  const config = await loadGlobalConfig();
  return Object.values(config.connections);
}

/**
 * Actualiza las preferencias globales
 * @param preferences - Objeto con las nuevas preferencias
 */
export async function updatePreferences(preferences: Record<string, any>): Promise<void> {
  const config = await loadGlobalConfig();
  config.preferences = {
    ...config.preferences,
    ...preferences
  };
  await saveGlobalConfig(config);
}

/**
 * Obtiene una preferencia específica
 * @param key - Clave de la preferencia
 * @param defaultValue - Valor predeterminado si no existe
 * @returns Valor de la preferencia o el valor predeterminado
 */
export async function getPreference<T>(key: string, defaultValue?: T): Promise<T | undefined> {
  const config = await loadGlobalConfig();
  return (config.preferences?.[key] as T) ?? defaultValue;
}