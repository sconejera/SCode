import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { spawn } from "node:child_process";
import { readFileSync, lstatSync } from "node:fs";
import { 
  listModels, 
  profileFingerprint, 
  protocols, 
  validateProfile, 
  type Protocol, 
  type ProviderProfile, 
  type Auth0Authentication, 
  type ProviderConfig,
  type ProviderConnection,
  type AutoDetectionMetadata,
  type AuthenticationMethod,
  universalDetector
} from "../../../packages/providers/src/index.ts";

type Connection = { profile: ProviderProfile; secret?: string };
type Ask = (label: string, hidden?: boolean) => Promise<string>;
export type ConnectionChoice = { value: string; label: string };
export interface ConnectionPrompt {
  ask(label: string, options?: { hidden?: boolean; initial?: string }): Promise<string>;
  choose(label: string, options: readonly ConnectionChoice[]): Promise<string>;
}

const protocolLabels: Record<Protocol, string> = {
  "openai-chat": "Chat Completions (OpenAI compatible)",
  "openai-responses": "Responses (OpenAI compatible)",
  "nvidia-nim": "NVIDIA NIM",
  "anthropic": "Anthropic Messages",
  "gemini": "Google Gemini",
  "ollama": "Ollama",
};

const baseEndpoints: Record<Protocol, string> = {
  "openai-chat": "https://api.openai.com/v1",
  "openai-responses": "https://api.openai.com/v1",
  "nvidia-nim": "https://integrate.api.nvidia.com/v1",
  "anthropic": "https://api.anthropic.com/v1",
  "gemini": "https://generativelanguage.googleapis.com/v1beta",
  "ollama": "http://localhost:11434",
};

const providers: readonly ConnectionChoice[] = [
  { value: "auto", label: "Detección automática (recomendado)" },
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic" },
  { value: "gemini", label: "Google Gemini" },
  { value: "nvidia-nim", label: "NVIDIA NIM" },
  { value: "ollama", label: "Ollama" },
  { value: "amazon-bedrock", label: "Amazon Bedrock (perfil AWS / SSO o API Key)" },
  { value: "compatible", label: "Endpoint propio o compatible" },
];

// New interface for detected provider connections
interface DetectedProviderConnection extends ProviderConnection {
  autoDetection?: AutoDetectionMetadata;
}

async function choose(ui: ConnectionPrompt, label: string, options: readonly ConnectionChoice[]): Promise<string> {
  const value = await ui.choose(label, options);
  if (!options.some((option) => option.value === value)) throw new Error("Selección inválida.");
  return value;
}

async function field(ui: ConnectionPrompt, label: string, initial?: string): Promise<string> {
  return (await ui.ask(label, { initial })).trim() || initial || "";
}

function apiKey(secret: string) {
  if (!secret || /[\x00-\x20\x7f]/.test(secret) || secret.length > 8192) throw new Error("API Key inválida.");
  return { credential: "SCODE_API_" + crypto.randomUUID().replace(/-/g, ""), credentialRevision: crypto.randomUUID(), secret };
}

function profileWithModel(profile: ProviderProfile, model: string): ProviderProfile {
  const changed = model !== profile.model;
  return validateProfile({ ...profile, model, ...(changed
    ? { capabilities: {}, contextTokens: undefined, inputUsdPerMillion: undefined, outputUsdPerMillion: undefined }
    : {}) });
}

export async function pickConnectionModel(
  profile: ProviderProfile, ui: ConnectionPrompt, signal: AbortSignal, getSecret: () => Promise<string | undefined>,
  initial?: string,
): Promise<ProviderProfile> {
  signal.throwIfAborted();
  const method = await choose(ui, "Modelo de " + profile.id, [
    ...(initial ? [{ value: "keep", label: "Usar el modelo actual · " + initial }] : []),
    { value: "catalog", label: "Buscar en el catálogo del proveedor" },
    { value: "manual", label: "Introducir el ID del modelo" },
  ]);
  if (method === "keep") return profileWithModel(profile, initial!);
  if (method === "manual") return profileWithModel(profile, await field(ui, "ID del modelo", initial));

  let models: Awaited<ReturnType<typeof listModels>> = [];
  let note = "El proveedor no devolvió modelos.";
  try {
    models = await listModels(profile, await getSecret(), signal);
  } catch (error) {
    signal.throwIfAborted();
    const detail = error instanceof Error ? " " + error.message.slice(0, 180) : "";
    note = "Catálogo no disponible." + detail;
  }
  if (!models.length) return profileWithModel(profile, await field(ui, note + " Introduce el ID del modelo.", initial));
  const options: ConnectionChoice[] = [{ value: "manual", label: "Introducir otro ID de modelo" }];
  const display = (value: string) => value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ");
  for (const [index, model] of models.entries()) {
    const label = display(model.label).slice(0, 100);
    options.push({ value: String(index), label: model.label === model.id ? label : label + " · " + display(model.id) });
  }
  const selected = await choose(ui, "Modelos disponibles · " + profile.id, options);
  return profileWithModel(profile, selected === "manual" ? await field(ui, "ID del modelo", initial) : models[Number(selected)]!.id);
}

async function login(profile: string, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("aws", ["sso", "login", "--profile", profile], { stdio: "inherit", signal, windowsHide: true });
    child.once("error", () => reject(new Error("No se pudo ejecutar AWS CLI.")));
    child.once("exit", code => code === 0 ? resolve() : reject(new Error("No se completó el inicio de sesión SSO.")));
  });
}

// Only collects explicit user choices. Does not make inference requests.
export async function bedrockConnection(
  ask: Ask, existing: readonly string[], menu?: ConnectionPrompt["choose"],
): Promise<Connection & { loginProfile?: string }> {
  const option = (question: string, label: string, options: ConnectionChoice[]) => menu ? menu(label, options) : ask(question);
  const method = await option("Conectar Amazon Bedrock\n  1. Perfil AWS (SSO o perfil con nombre)\n  2. Bedrock API Key\n  3. Auth0\nOpción: ", "Método de conexión de Bedrock", [
    { value: "1", label: "Perfil AWS (SSO o perfil con nombre)" }, 
    { value: "2", label: "Bedrock API Key" },
    { value: "3", label: "Auth0" },
  ]);
  if (method !== "1" && method !== "2" && method !== "3") throw new Error("Método de conexión inválido.");
  const id = await ask("Nombre de la conexión en SCode: ");
  if (!id || existing.includes(id)) throw new Error("Elige un identificador nuevo. Los perfiles existentes no se sobrescriben.");
  const region = await ask("Región AWS: ");
  if (!/^[a-z0-9-]+$/.test(region)) throw new Error("Región inválida.");
  const surface = await option("Endpoint (1. Runtime / 2. Mantle): ", "Endpoint de Bedrock", [
    { value: "1", label: "Runtime" }, { value: "2", label: "Mantle" },
  ]);
  if (surface !== "1" && surface !== "2") throw new Error("Endpoint inválido.");
  const mantle = surface === "2";
  const prefix = mantle ? await option("Ruta base de Mantle (1. /v1 / 2. /openai/v1): ", "Ruta base de Mantle", [
    { value: "1", label: "/v1" }, { value: "2", label: "/openai/v1" },
  ]) : "2";
  if (prefix !== "1" && prefix !== "2") throw new Error("Ruta inválida.");
  const endpoint = (mantle ? "https://bedrock-mantle." + region + ".api.aws" : "https://bedrock-runtime." + region + ".amazonaws.com") + (prefix === "1" ? "/v1" : "/openai/v1");
  const protocolChoice = await option("Protocolo del modelo (1. Chat Completions / 2. Responses): ", "Protocolo del modelo", [
    { value: "1", label: "Chat Completions" }, { value: "2", label: "Responses" },
  ]);
  if (protocolChoice !== "1" && protocolChoice !== "2") throw new Error("Protocolo inválido.");
  const protocol = protocolChoice === "1" ? "openai-chat" : "openai-responses";
  const model = await ask("ID del modelo: ");
  const output = await ask("Máximo de tokens de salida: ");
  if (!/^\d+$/.test(output)) throw new Error("Límite de salida inválido.");
  const common = { id, protocol, endpoint, model, maxOutputTokens: Number(output), ...(protocol === "openai-chat" ? { chatTokenLimit: "max_tokens", chatUsage: false } : {}) };
  
  if (method === "1") {
    const account = await ask("Nombre del perfil AWS CLI (SSO o IAM): ");
    const profile = validateProfile({ ...common, authentication: { type: "sigv4", profile: account, region, service: mantle ? "bedrock-mantle" : "bedrock" } });
    const start = await option("¿Iniciar sesión SSO ahora? [s/N]: ", "Sesión del perfil AWS", [
      { value: "s", label: "Iniciar sesión SSO en el navegador (AWS CLI)" },
      { value: "n", label: "Usar las credenciales del perfil existente" },
    ]);
    if (start && !/^[sn]$/i.test(start)) throw new Error("Respuesta inválida.");
    return { profile, ...(start.toLowerCase() === "s" ? { loginProfile: account } : {}) };
  }
  
  if (method === "3") {
    // Autenticación con Auth0
    const domain = await ask("Dominio Auth0 (ej: tenant.region.auth0.com): ");
    const clientId = await ask("Client ID Auth0: ");
    const audience = await ask("Audience (opcional): ");
    const scope = await ask("Scope (opcional, ej: read:models): ");
    
    // Generar una entrada de credencial especial para Auth0
    const auth0Credential = "SCODE_AUTH0_" + crypto.randomUUID().replace(/-/g, "");
    const secret = await ask("Client Secret (entrada oculta): ", true);
    
    const authConfig: Auth0Authentication = {
      type: "auth0",
      domain,
      clientId,
      ...(audience ? { audience } : {}),
      ...(scope ? { scope } : {})
    };
    
    const profile = validateProfile({ 
      ...common, 
      credential: auth0Credential,
      credentialRevision: crypto.randomUUID(),
      authentication: authConfig
    });
    
    return { profile, secret };
  }
  
  const reference = await ask("Variable de entorno con la API Key (Enter para introducir la clave): ");
  if (reference) return { profile: validateProfile({ ...common, credential: reference }) };
  const { secret, ...key } = apiKey(await ask("Bedrock API Key (entrada oculta): ", true));
  return { profile: validateProfile({ ...common, ...key }), secret };
}

function preserveMetadata(current: ProviderProfile | undefined, replacement: ProviderProfile): ProviderProfile {
  const merged = validateProfile({ ...current, ...replacement, capabilities: {} });
  return current && profileFingerprint(current) === profileFingerprint(merged)
    ? { ...merged, capabilities: current.capabilities } : merged;
}

function isBedrock(profile: ProviderProfile): boolean {
  return /^bedrock-(?:runtime\.[a-z0-9-]+\.amazonaws\.com|mantle\.[a-z0-9-]+\.api\.aws)$/.test(new URL(profile.endpoint).hostname);
}

async function manualConnectionFlow(
  ui: ConnectionPrompt, 
  existing: readonly string[], 
  signal: AbortSignal,
  options: { provider?: string; current?: ProviderProfile; readSecret?: (profile: ProviderProfile) => Promise<string | undefined> }
): Promise<Connection> {
  const current = options.current;
  const selected = options.provider || "";
  
  const id = current?.id ?? await field(ui, "Nombre de la conexión");
  if (!id || (!current && existing.includes(id))) throw new Error("Elige un identificador nuevo. Las conexiones existentes no se sobrescriben.");
  let protocol: Protocol;
  if (selected === "current" && current) protocol = current.protocol;
  else if (selected === "openai" || selected === "compatible") {
    const choices = selected === "openai" ? ["openai-chat", "openai-responses"] as const : protocols;
    protocol = await choose(ui, "Protocolo del proveedor", choices.map(value => ({ value, label: protocolLabels[value] }))) as Protocol;
  } else {
    if (!protocols.includes(selected as Protocol)) throw new Error("Proveedor no reconocido.");
    protocol = selected as Protocol;
  }

  const endpoint = await field(ui, "URL base del proveedor", current?.protocol === protocol ? current.endpoint :
    selected === "compatible" ? undefined : baseEndpoints[protocol]);
  const provisional = validateProfile({
    ...current, id, protocol, endpoint, model: current?.model ?? "catalog",
    maxOutputTokens: current?.maxOutputTokens ?? 4096,
    authentication: undefined, credential: undefined, credentialRevision: undefined, capabilities: {},
    chatTokenLimit: current?.protocol === protocol ? current.chatTokenLimit : undefined,
    chatUsage: current?.protocol === protocol ? current.chatUsage : undefined,
  });
  const sameDestination = current !== undefined && current.endpoint === provisional.endpoint && current.protocol === provisional.protocol;
  const authentication = await choose(ui, "Autenticación", [
    ...(sameDestination && (current?.credential || current?.authentication) ? [{ value: "keep", label: "Conservar la credencial actual" }] : []),
    { value: "key", label: "Introducir API Key (oculta y guardada en el sistema)" },
    { value: "auth0", label: "Auth0 (Client Credentials)" },
    { value: "none", label: "Sin credenciales (endpoint que no las requiere)" },
  ]);
  
  let entered: { credential?: string; credentialRevision?: string; secret?: string } | undefined;
  let authConfig: AuthenticationMethod | undefined;
  
  if (authentication === "key") {
    const apiKeyData = apiKey((await ui.ask("API Key", { hidden: true })).trim());
    entered = { credential: apiKeyData.credential, credentialRevision: apiKeyData.credentialRevision, secret: apiKeyData.secret };
  } else if (authentication === "auth0") {
    const domain = await field(ui, "Dominio Auth0 (ej: tenant.region.auth0.com)");
    const clientId = await field(ui, "Client ID Auth0");
    const audience = await field(ui, "Audience (opcional)");
    const scope = await field(ui, "Scope (opcional, ej: read:models)");
    
    // Para Auth0, creamos una entrada de credencial especial
    const auth0Credential = "SCODE_AUTH0_" + crypto.randomUUID().replace(/-/g, "");
    const secret = (await ui.ask("Client Secret", { hidden: true })).trim();
    
    authConfig = {
      type: "auth0",
      domain,
      clientId,
      ...(audience ? { audience } : {}),
      ...(scope ? { scope } : {})
    };
    
    entered = { 
      credential: auth0Credential, 
      credentialRevision: crypto.randomUUID(), 
      secret 
    };
  }
  
  const key = authentication === "keep" ? current?.credential : entered?.credential;
  const configured = preserveMetadata(current, {
    ...provisional,
    credential: key,
    credentialRevision: authentication === "keep" ? current?.credentialRevision : entered?.credentialRevision,
    authentication: authentication === "keep" ? current?.authentication : authConfig,
    ...(sameDestination ? {} : { contextTokens: undefined, inputUsdPerMillion: undefined, outputUsdPerMillion: undefined }),
  });
  
  return {
    profile: await pickConnectionModel(configured, ui, signal, async () => entered?.secret ?? await options.readSecret?.(configured),
      current?.protocol === protocol && current.endpoint === configured.endpoint ? current.model : undefined),
    secret: entered?.secret,
  };
}

export async function connectionWithPrompt(
  ui: ConnectionPrompt, existing: readonly string[], signal: AbortSignal,
  options: { provider?: string; current?: ProviderProfile; readSecret?: (profile: ProviderProfile) => Promise<string | undefined> } = {},
): Promise<Connection> {
  signal.throwIfAborted();
  const current = options.current;
  
  // First, try to detect available providers automatically
  let detectedProviders: ProviderConfig[] = [];
  try {
    detectedProviders = await universalDetector.detectAll();
  } catch (error) {
    console.debug(`Automatic detection failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  
  // Prepare provider choices with detected providers first
  const providerChoices: ConnectionChoice[] = [
    ...(current ? [{ value: "current", label: "Conservar el proveedor actual" }] : []),
    ...(detectedProviders.length > 0 ? [{ value: "auto", label: "Detección automática (recomendado)" }] : []),
    ...providers.filter(p => p.value !== "auto"), // Exclude auto from static list to avoid duplication
  ];
  
  const provider = options.provider ?? await choose(ui, "Proveedor de la conexión", providerChoices);
  const selected = provider === "bedrock" || provider === "1" ? "amazon-bedrock" : provider;
  
  if (selected === "current" && !current) throw new Error("No hay una conexión para editar.");
  
  // Handle automatic detection
  if (selected === "auto" || (selected === "current" && current?.autoDetection)) {
    if (selected === "auto") {
      // Show detected providers and let user choose one
      if (detectedProviders.length === 0) {
        throw new Error("No se detectaron proveedores automáticamente. Por favor, configura una conexión manualmente.");
      }
      
      const detectedChoices: ConnectionChoice[] = detectedProviders.map((config, index) => ({
        value: `detected-${index}`,
        label: `${config.id} (${config.protocol})`
      }));
      
      const selectedDetected = await choose(ui, "Proveedores detectados", [
        ...detectedChoices,
        { value: "manual", label: "Configurar manualmente" }
      ]);
      
      if (selectedDetected === "manual") {
        // Fall back to manual configuration
        return await manualConnectionFlow(ui, existing, signal, options);
      }
      
      const detectedIndex = parseInt(selectedDetected.replace("detected-", ""));
      const detectedConfig = detectedProviders[detectedIndex];
      
      if (!detectedConfig) {
        throw new Error("Proveedor detectado inválido.");
      }
      
      // Create profile from detected config
      const detectedProfile = universalDetector.convertToProfile(detectedConfig);
      
      // Add auto-detection metadata
      const autoDetectionMetadata: AutoDetectionMetadata = {
        detectedAt: new Date().toISOString(),
        confidence: "high",
        source: "discovery"
      };
      
      const profileWithDetection = validateProfile({
        ...detectedProfile,
        autoDetection: autoDetectionMetadata,
        capabilities: {}
      });
      
      // Let user choose model from the provider
      return {
        profile: await pickConnectionModel(
          profileWithDetection, 
          ui, 
          signal, 
          async () => {
            // For detected providers, secret comes from environment or credential store
            if (detectedConfig.credential) {
              return process.env[detectedConfig.credential] || await options.readSecret?.(profileWithDetection);
            }
            return undefined;
          }
        ),
        secret: detectedConfig.credential ? process.env[detectedConfig.credential] : undefined,
      };
    } else {
      // Current is already an auto-detected provider, allow changing model only
      return {
        profile: await pickConnectionModel(
          current, 
          ui, 
          signal, 
          async () => await options.readSecret?.(current),
          current.model
        ),
        secret: await options.readSecret?.(current),
      };
    }
  }
  
  // Handle Bedrock connections
  if (selected === "amazon-bedrock" || (selected === "current" && current && isBedrock(current))) {
    const previous = current && isBedrock(current) ? current : undefined;
    const host = previous ? new URL(previous.endpoint) : undefined;
    const region = previous?.authentication?.region ?? host?.hostname.split(".")[1];
    let requestedRegion = "";
    let mantle = false;
    let prefix = "2";
    const collected = await bedrockConnection(async (label, hidden) => {
      signal.throwIfAborted();
      if (label.startsWith("Nombre de la conexión")) return current?.id ?? field(ui, label);
      if (label.startsWith("Región AWS")) {
        requestedRegion = await field(ui, "Región asignada al proyecto AWS", region);
        return requestedRegion;
      }
      if (label.startsWith("ID del modelo")) return previous?.model ?? "catalog";
      if (label.startsWith("Máximo de tokens")) return field(ui, label, String(previous?.maxOutputTokens ?? 4096));
      if (label.startsWith("Nombre del perfil AWS CLI")) return field(ui, label, previous?.authentication?.profile);
      if (label.startsWith("Variable de entorno")) {
        const base = (mantle ? "https://bedrock-mantle." + requestedRegion + ".api.aws" : "https://bedrock-runtime." + requestedRegion + ".amazonaws.com") +
          (prefix === "1" ? "/v1" : "/openai/v1");
        if (!previous?.credential || previous.endpoint !== base) return "";
        return await choose(ui, "Credencial de Bedrock", [
          { value: "keep", label: "Conservar la credencial actual" },
          { value: "replace", label: "Introducir otra API Key" },
        ]) === "keep" ? previous.credential : "";
      }
      return (await ui.ask(label, { hidden })).trim();
    }, existing.filter((id) => id !== current?.id), async (label, entries) => {
      const value = await choose(ui, label, entries);
      if (label === "Endpoint de Bedrock") mantle = value === "2";
      if (label === "Ruta base de Mantle") prefix = value;
      return value;
    });
    if (collected.loginProfile) await login(collected.loginProfile, signal);
    const profile = preserveMetadata(current, {
      ...collected.profile,
      authentication: collected.profile.authentication,
      contextTokens: previous?.contextTokens,
      inputUsdPerMillion: previous?.inputUsdPerMillion,
      outputUsdPerMillion: previous?.outputUsdPerMillion,
      credentialRevision: collected.profile.credential !== undefined && collected.profile.credential === current?.credential
        ? current?.credentialRevision : collected.profile.credentialRevision,
    });
    return {
      profile: await pickConnectionModel(profile, ui, signal, async () => collected.secret ?? await options.readSecret?.(profile), previous?.model),
      secret: collected.secret,
    };
  }

  // Handle manual connection flow for other providers
  return await manualConnectionFlow(ui, existing, signal, { ...options, provider: selected });
}

export async function connectProfile(provider: string | undefined, existing: readonly string[], signal: AbortSignal): Promise<Connection> {
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw new Error("El asistente requiere una terminal interactiva.");
  signal.throwIfAborted();
  let muted = false;
  const output = new Writable({ write(chunk, _encoding, callback) {
    if (muted) callback();
    else process.stderr.write(chunk, callback);
  } });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  const closed = new AbortController();
  rl.once("close", () => closed.abort());
  rl.on("SIGINT", () => closed.abort());
  const active = AbortSignal.any([signal, closed.signal]);
  const ask = async (label: string, { hidden = false, initial }: { hidden?: boolean; initial?: string } = {}) => {
    active.throwIfAborted();
    const text = label.trimEnd() + (initial ? " [" + initial + "]" : "") + " ";
    if (!hidden) return (await rl.question(text, { signal: active })).trim() || initial || "";
    process.stderr.write(text);
    muted = true;
    try { return (await rl.question("", { signal: active })).trim(); }
    finally { muted = false; process.stderr.write("\n"); }
  };
  const ui: ConnectionPrompt = {
    ask,
    async choose(label, entries) {
      const choice = Number(await ask(label + "\n" + entries.map(({ label }, index) => "  " + (index + 1) + ". " + label).join("\n") + "\nOpción: "));
      if (!Number.isSafeInteger(choice) || !entries[choice - 1]) throw new Error("Selección inválida.");
      return entries[choice - 1]!.value;
    },
  };
  let result: Connection & { loginProfile?: string };
  try {
    const selected = provider ?? await choose(ui, "Conectar proveedor", [...providers, { value: "2", label: "Importar un perfil JSON existente" }]);
    if (["1", "amazon-bedrock", "bedrock"].includes(selected) && provider === "1") result = await bedrockConnection((label, hidden) => ask(label, { hidden }), existing);
    else if (selected === "2") {
      const path = await ask("Ruta del archivo JSON del perfil: ");
      const info = lstatSync(path);
      if (!info.isFile() || info.size > 1024 * 1024) throw new Error("Archivo de perfil inválido.");
      const profile = validateProfile(JSON.parse(readFileSync(path, "utf8")));
      if (existing.includes(profile.id)) throw new Error("Elige un identificador nuevo.");
      result = { profile };
    } else result = await connectionWithPrompt(ui, existing, active, { provider: selected });
  } finally { rl.close(); }
  if (result.loginProfile) await login(result.loginProfile, signal);
  return result;
}