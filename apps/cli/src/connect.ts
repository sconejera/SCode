import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { spawn } from "node:child_process";
import { readFileSync, lstatSync } from "node:fs";
import { validateProfile, type ProviderProfile } from "../../../packages/providers/src/index.ts";

type Connection = { profile: ProviderProfile; secret?: string };
type Ask = (label: string, hidden?: boolean) => Promise<string>;

async function login(profile: string, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("aws", ["sso", "login", "--profile", profile], { stdio: "inherit", signal, windowsHide: true });
    child.once("error", () => reject(new Error("No se pudo ejecutar AWS CLI.")));
    child.once("exit", code => code === 0 ? resolve() : reject(new Error("No se completó el inicio de sesión SSO.")));
  });
}

// Only collects explicit user choices. Does not make inference requests.
export async function bedrockConnection(ask: Ask, existing: readonly string[]): Promise<Connection & { loginProfile?: string }> {
  const method = await ask("Conectar Amazon Bedrock\n  1. Perfil AWS (SSO o perfil con nombre)\n  2. Bedrock API Key\nOpción: ");
  if (method !== "1" && method !== "2") throw new Error("Método de conexión inválido.");
  const id = await ask("Nombre de la conexión en SCode: ");
  if (!id || existing.includes(id)) throw new Error("Elige un identificador nuevo. Los perfiles existentes no se sobrescriben.");
  const region = await ask("Región AWS: ");
  if (!/^[a-z0-9-]+$/.test(region)) throw new Error("Región inválida.");
  const surface = await ask("Endpoint (1. Runtime / 2. Mantle): ");
  if (surface !== "1" && surface !== "2") throw new Error("Endpoint inválido.");
  const mantle = surface === "2";
  const prefix = mantle ? await ask("Ruta base de Mantle (1. /v1 / 2. /openai/v1): ") : "2";
  if (prefix !== "1" && prefix !== "2") throw new Error("Ruta inválida.");
  const endpoint = (mantle ? "https://bedrock-mantle." + region + ".api.aws" : "https://bedrock-runtime." + region + ".amazonaws.com") + (prefix === "1" ? "/v1" : "/openai/v1");
  const protocolChoice = await ask("Protocolo del modelo (1. Chat Completions / 2. Responses): ");
  if (protocolChoice !== "1" && protocolChoice !== "2") throw new Error("Protocolo inválido.");
  const protocol = protocolChoice === "1" ? "openai-chat" : "openai-responses";
  const model = await ask("ID del modelo: ");
  const output = await ask("Máximo de tokens de salida: ");
  if (!/^\d+$/.test(output)) throw new Error("Límite de salida inválido.");
  const common = { id, protocol, endpoint, model, maxOutputTokens: Number(output), ...(protocol === "openai-chat" ? { chatTokenLimit: "max_tokens", chatUsage: false } : {}) };
  if (method === "1") {
    const account = await ask("Nombre del perfil AWS CLI (SSO o IAM): ");
    const profile = validateProfile({ ...common, authentication: { type: "sigv4", profile: account, region, service: mantle ? "bedrock-mantle" : "bedrock" } });
    const start = await ask("¿Iniciar sesión SSO ahora? [s/N]: ");
    if (start && !/^[sn]$/i.test(start)) throw new Error("Respuesta inválida.");
    return { profile, ...(start.toLowerCase() === "s" ? { loginProfile: account } : {}) };
  }
  const reference = await ask("Variable de entorno con la API Key (Enter para introducir la clave): ");
  if (reference) return { profile: validateProfile({ ...common, credential: reference }) };
  const secret = await ask("Bedrock API Key (entrada oculta): ", true);
  if (!secret || /[\x00-\x20\x7f]/.test(secret) || secret.length > 8192) throw new Error("API Key inválida.");
  const credential = "SCODE_API_" + crypto.randomUUID().replace(/-/g, "");
  return { profile: validateProfile({ ...common, credential, credentialRevision: crypto.randomUUID() }), secret };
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
  const ask: Ask = async (label, hidden = false) => {
    active.throwIfAborted();
    if (!hidden) return (await rl.question(label, { signal: active })).trim();
    process.stderr.write(label);
    muted = true;
    try { return (await rl.question("", { signal: active })).trim(); }
    finally { muted = false; process.stderr.write("\n"); }
  };
  let result: Connection & { loginProfile?: string };
  try {
    const selected = provider ?? await ask("Conectar proveedor\n  1. Amazon Bedrock\n  2. Otro proveedor (perfil JSON configurable)\nOpción: ");
    if (["1", "amazon-bedrock", "bedrock"].includes(selected)) result = await bedrockConnection(ask, existing);
    else if (selected === "2") {
      const path = await ask("Ruta del archivo JSON del perfil: ");
      const info = lstatSync(path);
      if (!info.isFile() || info.size > 1024 * 1024) throw new Error("Archivo de perfil inválido.");
      const profile = validateProfile(JSON.parse(readFileSync(path, "utf8")));
      if (existing.includes(profile.id)) throw new Error("Elige un identificador nuevo.");
      result = { profile };
    } else throw new Error("Proveedor no reconocido. Usa el perfil JSON para cualquier otro proveedor.");
  } finally { rl.close(); }
  if (result.loginProfile) await login(result.loginProfile, signal);
  return result;
}
