import type { Json, JsonObject, ModelDelta, ToolCall } from "../../core/src/contracts.ts";
import { ProviderError, record, type ProviderProfile, type Auth0Authentication } from "./profile.ts";
import { authenticateSignedRequest } from "./sigv4.ts";

const maxFrame = 2_000_000;
const maxStream = 32_000_000;

export function object(value: unknown, label: string): JsonObject {
  const parsed = record(value);
  if (!parsed) throw new ProviderError(`Objeto de proveedor inválido: ${label}.`, "protocol");
  return parsed;
}

export function items(value: Json | undefined): Json[] {
  if (!Array.isArray(value)) throw new ProviderError("Se esperaba una lista del proveedor.", "protocol");
  return value;
}

export function string(value: Json | undefined): string {
  if (typeof value !== "string") throw new ProviderError("Campo textual del proveedor inválido.", "protocol");
  return value;
}

export function index(value: Json | undefined): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 1024) {
    throw new ProviderError("Índice de bloque del proveedor inválido.", "protocol");
  }
  return value;
}

function json(value: string): JsonObject {
  try { return object(JSON.parse(value) as unknown, "JSON"); } catch {
    throw new ProviderError("JSON del proveedor malformado.", "protocol");
  }
}

export function toolCall(id: Json | undefined, name: Json | undefined, args: Json | undefined): ToolCall {
  const call = { id: string(id), name: string(name), args: typeof args === "string" ? json(args) : object(args, "argumentos") };
  if (!call.id || call.id.length > 512 || /[\x00-\x20\x7f]/.test(call.id) || !/^[a-zA-Z0-9_-]{1,128}$/.test(call.name)) {
    throw new ProviderError("Identidad de herramienta inválida.", "protocol");
  }
  return call;
}

export function usage(input: Json | undefined, output: Json | undefined): ModelDelta | undefined {
  return typeof input === "number" && Number.isSafeInteger(input) && input >= 0 &&
    typeof output === "number" && Number.isSafeInteger(output) && output >= 0
    ? { type: "usage", input, output } : undefined;
}

export function truncated(): never {
  throw new ProviderError("El proveedor cerró el flujo sin confirmación final.", "protocol");
}

export async function send(profile: ProviderProfile, secret: string | undefined, path: string, signal: AbortSignal, body?: JsonObject): Promise<Response> {
  const headers = new Headers({ accept: body ? "text/event-stream, application/x-ndjson" : "application/json" });
  if (body) headers.set("content-type", "application/json");
  
  // Manejar autenticación específica del protocolo
  if (profile.protocol === "anthropic") {
    headers.set("anthropic-version", "2023-06-01");
    if (secret && !profile.authentication) headers.set("x-api-key", secret);
  } else if (profile.protocol === "gemini") {
    if (secret && !profile.authentication) headers.set("x-goog-api-key", secret);
  } else if (secret && !profile.authentication) {
    headers.set("authorization", `Bearer ${secret}`);
  }
  
  const url = new URL(`${profile.endpoint}/${path}`);
  const method = body ? "POST" : "GET";
  const payload = body ? JSON.stringify(body) : undefined;
  
  // Manejar autenticación explícita
  if (profile.authentication) {
    if (profile.authentication.type === "sigv4") {
      await authenticateSignedRequest(url, method, headers, payload ?? "", profile.authentication, signal);
    } else if (profile.authentication.type === "auth0") {
      // Para Auth0, obtenemos un token y lo usamos como Bearer token
      const token = await getAuth0Token(profile.authentication, secret);
      headers.set("authorization", `Bearer ${token}`);
    }
  } else if (profile.credential && !secret) {
    throw new ProviderError("Credencial del perfil no disponible.", "access");
  }
  
  if (secret && /[\x00-\x20\x7f]/.test(secret)) throw new ProviderError("Formato de credencial inválido.", "access");
  
  let response: Response;
  try {
    response = await fetch(url, {
      headers, method, body: payload, redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
    });
  } catch {
    signal.throwIfAborted();
    throw new ProviderError("No se pudo conectar con el proveedor.", "network");
  }
  if (!response.ok) {
    const status = response.status;
    let unsupported = false;
    if (body?.tools && [400, 422].includes(status)) {
      try {
        const data = await readJson(response, 32_768);
        const detail = record(data.error) ?? data;
        const code = detail.code;
        const message = typeof detail.message === "string" ? detail.message : typeof data.error === "string" ? data.error : "";
        unsupported = ["tools_not_supported", "tool_use_not_supported", "unsupported_tool_use"].includes(String(code)) ||
          /\b(?:this |the )?model (?:does not|doesn't) support (?:tools|tool calling|functions)\b/i.test(message) ||
          /\b(?:does not|doesn't) support tools\.?$/i.test(message);
      } catch { /* An incomplete error body cannot establish capability. */ }
    } else {
      void response.body?.cancel().catch(() => {});
    }
    // Classify 401/403 as access errors (will be mapped to "blocked" when probing capabilities)
    const kind = unsupported ? "unsupported" : status === 401 || status === 403 ? "access" : status === 429 ? "rate" : "remote";
    const rawRetry = response.headers.get("retry-after");
    const retryAfter = rawRetry && (/^\d+$/.test(rawRetry) || Number.isFinite(Date.parse(rawRetry))) ? rawRetry : undefined;
    throw new ProviderError(`El proveedor devolvió HTTP ${status}.`, kind, status, retryAfter);
  }
  return response;
}

export async function readJson(response: Response, limit = maxFrame): Promise<JsonObject> {
  const reader = response.body?.getReader();
  if (!reader) return truncated();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let raw = "";
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) return json(raw + decoder.decode());
      size += result.value.byteLength;
      if (size > limit) throw new ProviderError("Respuesta del proveedor demasiado grande.", "protocol");
      raw += decoder.decode(result.value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// Función para obtener un token de acceso de Auth0
async function getAuth0Token(auth: Auth0Authentication, secret: string | undefined): Promise<string> {
  if (!secret) {
    throw new ProviderError("Credencial del perfil no disponible para Auth0.", "access");
  }
  
  const domain = auth.domain.startsWith("https://") ? auth.domain : `https://${auth.domain}`;
  const tokenUrl = `${domain}/oauth/token`;
  
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: auth.clientId,
    client_secret: secret,
    ...(auth.audience ? { audience: auth.audience } : {}),
    ...(auth.scope ? { scope: auth.scope } : {})
  });
  
  try {
    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: body.toString()
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new ProviderError(`Error obteniendo token de Auth0: ${response.status} - ${errorText}`, "access");
    }
    
    const data = await response.json();
    const accessToken = data.access_token;
    
    if (!accessToken || typeof accessToken !== "string") {
      throw new ProviderError("Token de acceso no válido recibido de Auth0.", "access");
    }
    
    return accessToken;
  } catch (error) {
    if (error instanceof ProviderError) {
      throw error;
    }
    throw new ProviderError(`Error de red en autenticación Auth0: ${error instanceof Error ? error.message : String(error)}`, "network");
  }
}

export async function* frames(response: Response, mode: "sse" | "ndjson"): AsyncGenerator<JsonObject | "done"> {
  const reader = response.body?.getReader();
  if (!reader) return truncated();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let raw = "";
  let total = 0;
  let event = "";
  try {
    let done = false;
    while (!done) {
      const next = await reader.read();
      done = next.done;
      if (next.done) raw += decoder.decode();
      else {
        total += next.value.byteLength;
        if (total > maxStream) throw new ProviderError("Flujo del proveedor demasiado grande.", "protocol");
        raw += decoder.decode(next.value, { stream: true });
      }
      let cursor = 0;
      for (let newline = raw.indexOf("\n", cursor); newline !== -1; newline = raw.indexOf("\n", cursor)) {
        const line = raw.slice(cursor, newline).replace(/\r$/, "");
        cursor = newline + 1;
        if (line.length > maxFrame) throw new ProviderError("Trama del proveedor demasiado grande.", "protocol");
        if (mode === "ndjson") {
          if (line.trim()) yield json(line);
        } else if (line.startsWith("data:")) {
          event += line.slice(5).replace(/^ /, "") + "\n";
          if (event.length > maxFrame) throw new ProviderError("Evento del proveedor demasiado grande.", "protocol");
        } else if (line === "" && event) {
          const data = event.slice(0, -1);
          event = "";
          yield data === "[DONE]" ? "done" : json(data);
        }
      }
      raw = raw.slice(cursor);
      if (raw.length > maxFrame) throw new ProviderError("Trama del proveedor demasiado grande.", "protocol");
    }
    if (mode === "ndjson" && raw.trim()) yield json(raw);
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
