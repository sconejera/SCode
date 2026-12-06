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

export type SignedAuthentication = { type: "sigv4"; profile: string; region: string; service: string };

export type Auth0Authentication = { 
  type: "auth0"; 
  domain: string; 
  clientId: string; 
  audience?: string;
  scope?: string;
};

export type ProviderProfile = {
  id: string;
  protocol: Protocol;
  endpoint: string;
  model: string;
  credential?: string;
  authentication?: SignedAuthentication | Auth0Authentication;
  credentialRevision?: string;
  maxOutputTokens: number;
  contextTokens?: number;
  chatTokenLimit?: "max_tokens" | "max_completion_tokens";
  chatUsage?: boolean;
  inputUsdPerMillion?: number;
  outputUsdPerMillion?: number;
  capabilities?: Partial<Record<Capability, CapabilityEvidence>>;
};

export class ProviderError extends Error {
  constructor(message: string, readonly kind: "profile" | "access" | "rate" | "remote" | "network" | "protocol" | "unsupported",
    readonly status?: number, readonly retryAfter?: string) {
    super(message);
    this.name = "ProviderError";
  }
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

export const profileFingerprint = (profile: ProviderProfile): string => JSON.stringify([
  profile.id, profile.protocol, profile.endpoint, profile.model, profile.credential ?? null, profile.credentialRevision ?? null,
  profile.chatTokenLimit ?? null, profile.chatUsage ?? null,
  ...(profile.authentication ? [profile.authentication.type, profile.authentication.profile, profile.authentication.region, profile.authentication.service] : []),
]);

function localHost(url: URL): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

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
  let authentication: SignedAuthentication | Auth0Authentication | undefined;
  if (source.authentication !== undefined) {
    const auth = record(source.authentication);
    if (!auth || (auth.type !== "sigv4" && auth.type !== "auth0")) throw new ProviderError("Método de autenticación no admitido.", "profile");
    
    if (auth.type === "sigv4") {
      const account = validString(auth.profile, "authentication.profile");
      const region = validString(auth.region, "authentication.region");
      const service = validString(auth.service, "authentication.service");
      if (account.startsWith("-") || !/^[a-z0-9-]+$/.test(region) || !/^[a-z0-9-]+$/.test(service) ||
        endpoint.protocol !== "https:" || credential !== undefined) {
        throw new ProviderError("La firma SigV4 exige HTTPS, perfil, región y servicio explícitos, sin clave API simultánea.", "profile");
      }
      authentication = { type: "sigv4", profile: account, region, service };
    } else if (auth.type === "auth0") {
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
      const audience = auth.audience !== undefined ? validString(auth.audience, "authentication.audience") : undefined;
      const scope = auth.scope !== undefined ? validString(auth.scope, "authentication.scope") : undefined;
      
      authentication = { type: "auth0", domain, clientId, ...(audience ? { audience } : {}), ...(scope ? { scope } : {}) };
    }
  }
  const credentialRevision = source.credentialRevision === undefined ? undefined : validString(source.credentialRevision, "credentialRevision");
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
  const profile: ProviderProfile = {
    id, protocol, endpoint: endpoint.href.replace(/\/+$/, ""), model, credential, credentialRevision, maxOutputTokens, contextTokens,
    ...(authentication ? { authentication } : {}),
    chatTokenLimit: source.chatTokenLimit, chatUsage: source.chatUsage,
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
