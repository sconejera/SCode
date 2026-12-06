import type { JsonObject } from "../../core/src/contracts.ts";
import { validateEnvironmentVariableName } from "./utils.ts";

export const protocols = ["openai-chat", "openai-responses", "nvidia-nim", "anthropic", "gemini", "ollama"] as const;
export type Protocol = typeof protocols[number];
const capabilities = ["tools", "streaming", "parallelTools", "image", "audio", "video", "document"] as const;
export type Capability = typeof capabilities[number];
const statuses = ["declared", "observed", "unsupported", "indeterminate", "blocked"] as const;
export type CapabilityStatus = typeof statuses[number];

export type CapabilityEvidence = {
  status: CapabilityStatus;
  source: string;
  checkedAt: string;
  fingerprint: string;
};

export type Authentication = SignedAuthentication | Auth0Authentication | OAuth2Authentication | AwsAuthentication;

// Tipos de autenticación existentes
export type SignedAuthentication = { type: "sigv4"; profile: string; region: string; service: string };

export type Auth0Authentication = { 
  type: "auth0"; 
  domain: string; 
  clientId: string; 
  audience?: string;
  scope?: string;
};

// Nuevos tipos de autenticación
export type OAuth2Authentication = {
  type: "oauth2";
  clientId: string;
  tokenUrl: string;
  audience?: string;
  scope?: string;
  grantType?: string;
};

export type AwsAuthentication = {
  type: "aws";
  profile?: string;
  region?: string;
  service?: string;
};

export type ApiKeyAuthentication = {
  type: "api-key";
  header: string;
  value: string;
};

export type AuthenticationMethod = 
  | SignedAuthentication 
  | Auth0Authentication 
  | OAuth2Authentication
  | AwsAuthentication
  | ApiKeyAuthentication;

// Nueva interfaz ProviderConnection para representar una conexión a un proveedor (sin modelo específico)
// Esta interfaz representa una cuenta/proveedor, sin especificar un modelo particular
export type ProviderConnection = {
  id: string;
  name: string;
  protocol: Protocol;
  endpoint: string;
  authentication: AuthenticationMethod;
  credential?: string;
  credentialRevision?: string;
  metadata?: Record<string, unknown>;
  autoDetected?: boolean;
  lastValidated?: string;
};

// Interfaz ProviderProfile para representar una sesión con un modelo específico
// Esta interfaz representa una sesión con un modelo específico de un proveedor
export type ProviderProfile = {
  id: string;
  protocol: Protocol;
  endpoint: string;
  model: string;
  credential?: string;
  authentication?: AuthenticationMethod;
  credentialRevision?: string;
  maxOutputTokens: number;
  contextTokens?: number;
  chatTokenLimit?: "max_tokens" | "max_completion_tokens";
  chatUsage?: boolean;
  inputUsdPerMillion?: number;
  outputUsdPerMillion?: number;
  capabilities?: Partial<Record<Capability, CapabilityEvidence>>;
  // Campos adicionales para autodetección y metadatos
  providerId?: string;
  autoDetection?: AutoDetectionMetadata;
};

// Interfaz para metadatos de autodetección
export type AutoDetectionMetadata = {
  detectedAt: string;
  confidence: "high" | "medium" | "low";
  source: "env" | "config" | "discovery" | "manual";
  discoveredModels?: string[];
};

export class ProviderError extends Error {
  constructor(message: string, readonly kind: "profile" | "access" | "rate" | "remote" | "network" | "protocol" | "unsupported",
    readonly status?: number, readonly retryAfter?: string) {
    super(message);
    this.name = "ProviderError";
  }
}

// Función para generar la huella digital de una conexión de proveedor
export const connectionFingerprint = (connection: ProviderConnection): string => JSON.stringify([
  connection.id, connection.protocol, connection.endpoint, connection.credential ?? null, connection.credentialRevision ?? null,
  ...(connection.authentication ? [
    connection.authentication.type,
    ...('profile' in connection.authentication ? [connection.authentication.profile] : []),
    ...('region' in connection.authentication ? [connection.authentication.region] : []),
    ...('service' in connection.authentication ? [connection.authentication.service] : []),
    ...('domain' in connection.authentication ? [connection.authentication.domain] : []),
    ...('clientId' in connection.authentication ? [connection.authentication.clientId] : [])
  ] : []),
]);

// Función para validar una conexión de proveedor
export function validateConnection(input: unknown): ProviderConnection {
  const source = record(input);
  if (!source) throw new ProviderError("Se esperaba una conexión de proveedor.", "profile");
  
  const id = validString(source.id, "id");
  const name = validString(source.name, "name");
  const protocol = validString(source.protocol, "protocol") as Protocol;
  if (!protocols.includes(protocol)) throw new ProviderError("Protocolo de proveedor no implementado.", "unsupported");
  
  let endpoint: URL;
  try { endpoint = new URL(validString(source.endpoint, "endpoint")); } catch {
    throw new ProviderError("Configura una URL base absoluta para el proveedor.", "profile");
  }
  
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    !(endpoint.protocol === "https:" || endpoint.protocol === "http:" && localHost(endpoint))) {
    throw new ProviderError("La URL del proveedor admite HTTPS o HTTP de loopback, sin credenciales, consulta ni fragmento.", "profile");
  }
  
  const credential = source.credential === undefined ? undefined : validString(source.credential, "credential");
  if (credential !== undefined && !validateEnvironmentVariableName(credential)) {
    throw new ProviderError("La credencial debe ser una referencia de entorno válida (alfanumérica, guion bajo, comenzando con letra o guion bajo).", "profile");
  }
  
  let authentication: AuthenticationMethod | undefined;
  if (source.authentication !== undefined) {
    const auth = record(source.authentication);
    if (!auth || !["sigv4", "auth0", "oauth2", "aws", "api-key"].includes(auth.type as string)) 
      throw new ProviderError("Método de autenticación no admitido.", "profile");
    
    switch (auth.type) {
      case "sigv4": {
        const account = validString(auth.profile, "authentication.profile");
        const region = validString(auth.region, "authentication.region");
        const service = validString(auth.service, "authentication.service");
        if (account.startsWith("-") || !/^[a-z0-9-]+$/.test(region) || !/^[a-z0-9-]+$/.test(service) ||
          endpoint.protocol !== "https:" || credential !== undefined) {
          throw new ProviderError("La firma SigV4 exige HTTPS, perfil, región y servicio explícitos, sin clave API simultánea.", "profile");
        }
        authentication = { type: "sigv4", profile: account, region, service };
        break;
      }
      
      case "auth0": {
        const domain = validString(auth.domain, "authentication.domain");
        const clientId = validString(auth.clientId, "authentication.clientId");
        
        // Validar que el dominio tenga un formato válido
        try {
          const domainUrl = new URL(domain.startsWith("https://") ? domain : `https://${domain}`);
          if (domainUrl.protocol !== "https:") {
            throw new ProviderError("El dominio Auth0 debe usar HTTPS.", "profile");
          }
        } catch {
          throw new ProviderError("Dominio Auth0 inválido.", "profile");
        }
        
        // Validar clientId
        if (!clientId || /[\x00-\x20\x7f]/.test(clientId)) {
          throw new ProviderError("ClientId Auth0 inválido.", "profile");
        }
        
        // Validar audience y scope si están presentes
        const audience = validOptionalString(auth.audience, "authentication.audience");
        const scope = validOptionalString(auth.scope, "authentication.scope");
        
        authentication = { type: "auth0", domain, clientId, ...(audience ? { audience } : {}), ...(scope ? { scope } : {}) };
        break;
      }
      
      case "oauth2": {
        const clientId = validString(auth.clientId, "authentication.clientId");
        const tokenUrl = validString(auth.tokenUrl, "authentication.tokenUrl");
        
        // Validar que el tokenUrl tenga un formato válido
        try {
          const tokenUrlObj = new URL(tokenUrl);
          if (tokenUrlObj.protocol !== "https:") {
            throw new ProviderError("La URL del token OAuth2 debe usar HTTPS.", "profile");
          }
        } catch {
          throw new ProviderError("URL del token OAuth2 inválida.", "profile");
        }
        
        // Validar clientId
        if (!clientId || /[\x00-\x20\x7f]/.test(clientId)) {
          throw new ProviderError("ClientId OAuth2 inválido.", "profile");
        }
        
        // Validar audience y scope si están presentes
        const audience = validOptionalString(auth.audience, "authentication.audience");
        const scope = validOptionalString(auth.scope, "authentication.scope");
        const grantType = validOptionalString(auth.grantType, "authentication.grantType");
        
        authentication = { type: "oauth2", clientId, tokenUrl, ...(audience ? { audience } : {}), ...(scope ? { scope } : {}), ...(grantType ? { grantType } : {}) };
        break;
      }
      
      case "aws": {
        const profile = validOptionalString(auth.profile, "authentication.profile");
        const region = validOptionalString(auth.region, "authentication.region");
        const service = validOptionalString(auth.service, "authentication.service");
        
        // Validar que el perfil tenga un formato válido si está presente
        if (profile !== undefined && (profile.startsWith("-") || !/^[a-zA-Z0-9-_]+$/.test(profile))) {
          throw new ProviderError("Nombre de perfil AWS inválido.", "profile");
        }
        
        // Validar que la región tenga un formato válido si está presente
        if (region !== undefined && (!/^[a-z0-9-]+$/.test(region))) {
          throw new ProviderError("Región AWS inválida.", "profile");
        }
        
        // Validar que el service tenga un formato válido si está presente
        if (service !== undefined && (!/^[a-z0-9-]+$/.test(service))) {
          throw new ProviderError("Servicio AWS inválido.", "profile");
        }
        
        authentication = { type: "aws", ...(profile ? { profile } : {}), ...(region ? { region } : {}), ...(service ? { service } : {}) };
        break;
      }
      
      case "api-key": {
        const header = validString(auth.header, "authentication.header");
        const value = validString(auth.value, "authentication.value");
        
        // Validar que el header no esté vacío
        if (!header.trim()) {
          throw new ProviderError("Header de API Key no puede estar vacío.", "profile");
        }
        
        // Validar que el value no esté vacío
        if (!value.trim()) {
          throw new ProviderError("Valor de API Key no puede estar vacío.", "profile");
        }
        
        authentication = { type: "api-key", header, value };
        break;
      }
      
      default:
        throw new ProviderError("Método de autenticación no admitido.", "profile");
    }
  }
  
  const credentialRevision = validOptionalString(source.credentialRevision, "credentialRevision");
  const autoDetected = source.autoDetected === undefined ? undefined : Boolean(source.autoDetected);
  const lastValidated = validOptionalString(source.lastValidated, "lastValidated");
  
  // Validar metadatos si están presentes
  let metadata: Record<string, unknown> | undefined;
  if (source.metadata !== undefined) {
    const meta = record(source.metadata);
    if (!meta) throw new ProviderError("Metadatos inválidos.", "profile");
    metadata = meta;
  }
  
  const connection: ProviderConnection = {
    id, name, protocol, endpoint: endpoint.href.replace(/\/+$/, ""), authentication: authentication!, credential, credentialRevision,
    ...(metadata ? { metadata } : {}),
    ...(autoDetected ? { autoDetected } : {}),
    ...(lastValidated ? { lastValidated } : {})
  };
  
  return connection;
}

export function record(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : undefined;
}

function validString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 2048 || /[\x00-\x1f\x7f]/.test(value)) {
    throw new ProviderError(`Campo de perfil inválido: ${label}.`, "profile");
  }
  return value.trim();
}

function validOptionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  return validString(value, label);
}

function positiveInteger(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new ProviderError(`Límite inválido: ${label}.`, "profile");
  }
  return value;
}

function rate(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new ProviderError(`Tarifa inválida: ${label}.`, "profile");
  }
  return value;
}

// Función para generar la huella digital de un perfil de proveedor (sesión con modelo específico)
export const profileFingerprint = (profile: ProviderProfile): string => JSON.stringify([
  profile.id, profile.protocol, profile.endpoint, profile.model, profile.credential ?? null, profile.credentialRevision ?? null,
  profile.chatTokenLimit ?? null, profile.chatUsage ?? null,
  ...(profile.authentication ? [
    profile.authentication.type,
    ...('profile' in profile.authentication ? [profile.authentication.profile] : []),
    ...('region' in profile.authentication ? [profile.authentication.region] : []),
    ...('service' in profile.authentication ? [profile.authentication.service] : []),
    ...('domain' in profile.authentication ? [profile.authentication.domain] : []),
    ...('clientId' in profile.authentication ? [profile.authentication.clientId] : []),
    ...('tokenUrl' in profile.authentication ? [profile.authentication.tokenUrl] : []),
    ...('audience' in profile.authentication ? [profile.authentication.audience] : []),
    ...('scope' in profile.authentication ? [profile.authentication.scope] : []),
    ...('grantType' in profile.authentication ? [profile.authentication.grantType] : [])
  ] : []),
]);

function localHost(url: URL): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

// Función para validar un perfil de proveedor (sesión con modelo específico)
export function validateProfile(input: unknown): ProviderProfile {
  const source = record(input);
  if (!source) throw new ProviderError("Se esperaba un perfil de modelo.", "profile");
  const id = validString(source.id, "id");
  const protocol = validString(source.protocol, "protocol") as Protocol;
  if (!protocols.includes(protocol)) throw new ProviderError("Protocolo de modelo no implementado.", "unsupported");
  const model = validString(source.model, "model");
  let endpoint: URL;
  try { endpoint = new URL(validString(source.endpoint, "endpoint")); } catch {
    throw new ProviderError("Configura una URL base absoluta para el proveedor.", "profile");
  }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    !(endpoint.protocol === "https:" || endpoint.protocol === "http:" && localHost(endpoint))) {
    throw new ProviderError("La URL del proveedor admite HTTPS o HTTP de loopback, sin credenciales, consulta ni fragmento.", "profile");
  }
  const credential = source.credential === undefined ? undefined : validString(source.credential, "credential");
  if (credential !== undefined && !validateEnvironmentVariableName(credential)) {
    throw new ProviderError("La credencial debe ser una referencia de entorno válida (alfanumérica, guion bajo, comenzando con letra o guion bajo).", "profile");
  }
  let authentication: AuthenticationMethod | undefined;
  if (source.authentication !== undefined) {
    const auth = record(source.authentication);
    if (!auth || !["sigv4", "auth0", "oauth2", "aws", "api-key"].includes(auth.type as string)) 
      throw new ProviderError("Método de autenticación no admitido.", "profile");
    
    switch (auth.type) {
      case "sigv4": {
        const account = validString(auth.profile, "authentication.profile");
        const region = validString(auth.region, "authentication.region");
        const service = validString(auth.service, "authentication.service");
        if (account.startsWith("-") || !/^[a-z0-9-]+$/.test(region) || !/^[a-z0-9-]+$/.test(service) ||
          endpoint.protocol !== "https:" || credential !== undefined) {
          throw new ProviderError("La firma SigV4 exige HTTPS, perfil, región y servicio explícitos, sin clave API simultánea.", "profile");
        }
        authentication = { type: "sigv4", profile: account, region, service };
        break;
      }
      
      case "auth0": {
        const domain = validString(auth.domain, "authentication.domain");
        const clientId = validString(auth.clientId, "authentication.clientId");
        
        // Validar que el dominio tenga un formato válido
        try {
          const domainUrl = new URL(domain.startsWith("https://") ? domain : `https://${domain}`);
          if (domainUrl.protocol !== "https:") {
            throw new ProviderError("El dominio Auth0 debe usar HTTPS.", "profile");
          }
        } catch {
          throw new ProviderError("Dominio Auth0 inválido.", "profile");
        }
        
        // Validar clientId
        if (!clientId || /[\x00-\x20\x7f]/.test(clientId)) {
          throw new ProviderError("ClientId Auth0 inválido.", "profile");
        }
        
        // Validar audience y scope si están presentes
        const audience = validOptionalString(auth.audience, "authentication.audience");
        const scope = validOptionalString(auth.scope, "authentication.scope");
        
        authentication = { type: "auth0", domain, clientId, ...(audience ? { audience } : {}), ...(scope ? { scope } : {}) };
        break;
      }
      
      case "oauth2": {
        const clientId = validString(auth.clientId, "authentication.clientId");
        const tokenUrl = validString(auth.tokenUrl, "authentication.tokenUrl");
        
        // Validar que el tokenUrl tenga un formato válido
        try {
          const tokenUrlObj = new URL(tokenUrl);
          if (tokenUrlObj.protocol !== "https:" && tokenUrlObj.protocol !== "http:") {
            throw new ProviderError("La URL del token OAuth2 debe usar HTTP o HTTPS.", "profile");
          }
        } catch {
          throw new ProviderError("URL del token OAuth2 inválida.", "profile");
        }
        
        // Validar clientId
        if (!clientId || /[\x00-\x20\x7f]/.test(clientId)) {
          throw new ProviderError("ClientId OAuth2 inválido.", "profile");
        }
        
        // Validar audience y scope si están presentes
        const audience = validOptionalString(auth.audience, "authentication.audience");
        const scope = validOptionalString(auth.scope, "authentication.scope");
        const grantType = validOptionalString(auth.grantType, "authentication.grantType");
        
        authentication = { 
          type: "oauth2", 
          clientId, 
          tokenUrl, 
          ...(audience ? { audience } : {}), 
          ...(scope ? { scope } : {}),
          ...(grantType ? { grantType } : {})
        };
        break;
      }
      
      case "aws": {
        // Validar perfil si está presente
        const profile = validOptionalString(auth.profile, "authentication.profile");
        if (profile !== undefined && (profile.startsWith("-") || !/^[a-zA-Z0-9-_]+$/.test(profile))) {
          throw new ProviderError("Nombre de perfil AWS inválido.", "profile");
        }
        
        // Validar región si está presente
        const region = validOptionalString(auth.region, "authentication.region");
        if (region !== undefined && !/^[a-z0-9-]+$/.test(region)) {
          throw new ProviderError("Región AWS inválida.", "profile");
        }
        
        // Validar servicio si está presente
        const service = validOptionalString(auth.service, "authentication.service");
        if (service !== undefined && !/^[a-z0-9-]+$/.test(service)) {
          throw new ProviderError("Servicio AWS inválido.", "profile");
        }
        
        authentication = { 
          type: "aws", 
          ...(profile ? { profile } : {}), 
          ...(region ? { region } : {}), 
          ...(service ? { service } : {}) 
        };
        break;
      }
      
      case "api-key": {
        const header = validString(auth.header, "authentication.header");
        const value = validString(auth.value, "authentication.value");
        
        // Validar que el header no esté vacío
        if (!header.trim()) {
          throw new ProviderError("Header de API Key no puede estar vacío.", "profile");
        }
        
        // Validar que el value no esté vacío
        if (!value.trim()) {
          throw new ProviderError("Valor de API Key no puede estar vacío.", "profile");
        }
        
        authentication = { type: "api-key", header, value };
        break;
      }
      
      default:
        throw new ProviderError("Método de autenticación no admitido.", "profile");
    }
  }
  const credentialRevision = validOptionalString(source.credentialRevision, "credentialRevision");
  const maxOutputTokens = positiveInteger(source.maxOutputTokens, "maxOutputTokens");
  const contextTokens = source.contextTokens === undefined ? undefined : positiveInteger(source.contextTokens, "contextTokens");
  if (contextTokens !== undefined && maxOutputTokens >= contextTokens) {
    throw new ProviderError("El contexto debe superar el límite de salida.", "profile");
  }
  if (source.chatTokenLimit !== undefined && source.chatTokenLimit !== "max_tokens" && source.chatTokenLimit !== "max_completion_tokens") {
    throw new ProviderError("Campo chatTokenLimit inválido.", "profile");
  }
  if (source.chatUsage !== undefined && typeof source.chatUsage !== "boolean") {
    throw new ProviderError("Campo chatUsage inválido.", "profile");
  }
  
  // Validar campos de autodetección si están presentes
  const providerId = validOptionalString(source.providerId, "providerId");
  
  let autoDetection: AutoDetectionMetadata | undefined;
  if (source.autoDetection !== undefined) {
    const autoDetectData = record(source.autoDetection);
    if (!autoDetectData) throw new ProviderError("Metadatos de autodetección inválidos.", "profile");
    
    const detectedAt = validString(autoDetectData.detectedAt, "autoDetection.detectedAt");
    // Validar que detectedAt sea una fecha válida
    if (!Number.isFinite(Date.parse(detectedAt))) {
      throw new ProviderError("Fecha de detección inválida.", "profile");
    }
    
    const confidence = validString(autoDetectData.confidence, "autoDetection.confidence") as "high" | "medium" | "low";
    if (!["high", "medium", "low"].includes(confidence)) {
      throw new ProviderError("Confianza de autodetección inválida.", "profile");
    }
    
    const sourceType = validString(autoDetectData.source, "autoDetection.source") as "env" | "config" | "discovery" | "manual";
    if (!["env", "config", "discovery", "manual"].includes(sourceType)) {
      throw new ProviderError("Fuente de autodetección inválida.", "profile");
    }
    
    let discoveredModels: string[] | undefined;
    if (autoDetectData.discoveredModels !== undefined) {
      if (!Array.isArray(autoDetectData.discoveredModels)) {
        throw new ProviderError("Modelos descubiertos deben ser un arreglo.", "profile");
      }
      discoveredModels = autoDetectData.discoveredModels.map((model: unknown, index: number) => 
        validString(model, `autoDetection.discoveredModels[${index}]`));
    }
    
    autoDetection = { detectedAt, confidence, source: sourceType, ...(discoveredModels ? { discoveredModels } : {}) };
  }
  
  const profile: ProviderProfile = {
    id, protocol, endpoint: endpoint.href.replace(/\/+$/, ""), model, credential, credentialRevision, maxOutputTokens, contextTokens,
    ...(authentication ? { authentication } : {}),
    ...(providerId ? { providerId } : {}),
    ...(autoDetection ? { autoDetection } : {}),
    chatTokenLimit: source.chatTokenLimit as "max_tokens" | "max_completion_tokens" | undefined, 
    chatUsage: source.chatUsage as boolean | undefined,
    inputUsdPerMillion: rate(source.inputUsdPerMillion, "inputUsdPerMillion"),
    outputUsdPerMillion: rate(source.outputUsdPerMillion, "outputUsdPerMillion"),
  };
  const configured = source.capabilities === undefined ? undefined : record(source.capabilities);
  if (source.capabilities !== undefined && !configured) throw new ProviderError("Capacidades de perfil inválidas.", "profile");
  const entries: ProviderProfile["capabilities"] = {};
  for (const [key, raw] of Object.entries(configured ?? {})) {
    if (!capabilities.includes(key as Capability)) throw new ProviderError(`Capacidad desconocida: ${key}.`, "profile");
    const value = record(raw);
    const status = value?.status as CapabilityStatus;
    if (!value || !statuses.includes(status) || typeof value.fingerprint !== "string" || !Number.isFinite(Date.parse(String(value.checkedAt)))) {
      throw new ProviderError(`Evidencia inválida para ${key}.`, "profile");
    }
    entries[key as Capability] = {
      status, source: validString(value.source, key), checkedAt: String(value.checkedAt), fingerprint: value.fingerprint,
    };
  }
  return { ...profile, capabilities: entries };
}

export function evidence(profile: ProviderProfile, status: CapabilityStatus, source: string): CapabilityEvidence {
  return { status, source, checkedAt: new Date().toISOString(), fingerprint: profileFingerprint(profile) };
}

export function updateCredentialRevision(profile: ProviderProfile): ProviderProfile {
  return { ...profile, credentialRevision: crypto.randomUUID(), capabilities: {} };
}

export function hasCapability(profile: ProviderProfile, capability: Capability): boolean {
  const entry = profile.capabilities?.[capability];
  return entry?.fingerprint === profileFingerprint(profile) && ["observed", "declared"].includes(entry.status);
}

// Función para crear un perfil de proveedor a partir de una conexión de proveedor
export function createProfileFromConnection(connection: ProviderConnection, model: string, overrides?: Partial<ProviderProfile>): ProviderProfile {
  return {
    id: `${connection.id}:${model}`,
    protocol: connection.protocol,
    endpoint: connection.endpoint,
    model,
    credential: connection.credential,
    authentication: connection.authentication,
    credentialRevision: connection.credentialRevision,
    // Valores predeterminados para campos requeridos
    maxOutputTokens: overrides?.maxOutputTokens ?? 4096,
    contextTokens: overrides?.contextTokens,
    chatTokenLimit: overrides?.chatTokenLimit,
    chatUsage: overrides?.chatUsage,
    inputUsdPerMillion: overrides?.inputUsdPerMillion,
    outputUsdPerMillion: overrides?.outputUsdPerMillion,
    capabilities: overrides?.capabilities,
    providerId: connection.id,
    // Copiar campos de autodetección si están presentes
    ...(connection.autoDetected ? { 
      autoDetection: {
        detectedAt: connection.lastValidated || new Date().toISOString(),
        confidence: "high",
        source: "config"
      }
    } : {})
  };
}

export type RouteRequirements = {
  allowedIds: readonly string[];
  capabilities?: readonly Capability[];
  preferred?: string;
  localOnly?: boolean;
  inputTokens?: number;
  outputTokens?: number;
  budgetUsd?: number;
};

export function routeModel(profiles: readonly ProviderProfile[], requirements: RouteRequirements) {
  for (const value of [requirements.inputTokens, requirements.outputTokens, requirements.budgetUsd]) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new ProviderError("Presupuesto de ruta inválido.", "profile");
  }
  const eligible = profiles.flatMap((profile) => {
    if (!requirements.allowedIds.includes(profile.id) || (requirements.localOnly && !localHost(new URL(profile.endpoint))) ||
      !(requirements.capabilities ?? []).every((capability) => hasCapability(profile, capability))) return [];
    const output = requirements.outputTokens ?? profile.maxOutputTokens;
    const input = requirements.inputTokens;
    if (output > profile.maxOutputTokens || (input !== undefined && profile.contextTokens !== undefined && input + output > profile.contextTokens)) return [];
    const estimatedUsd = input === undefined || profile.inputUsdPerMillion === undefined || profile.outputUsdPerMillion === undefined
      ? null : (input * profile.inputUsdPerMillion + output * profile.outputUsdPerMillion) / 1_000_000;
    if (requirements.budgetUsd !== undefined && (estimatedUsd === null || estimatedUsd > requirements.budgetUsd)) return [];
    return [{ profile, estimatedUsd }];
  }).sort((a, b) => (a.estimatedUsd ?? Infinity) - (b.estimatedUsd ?? Infinity));
  const selected = requirements.preferred === undefined ? eligible[0] : eligible.find(({ profile }) => profile.id === requirements.preferred);
  if (!selected) throw new ProviderError("No hay un perfil autorizado y compatible para la solicitud.", "unsupported");
  return { ...selected, reason: requirements.preferred === undefined ? "Perfil compatible autorizado por capacidad y presupuesto." : "Perfil seleccionado explícitamente." };
}
