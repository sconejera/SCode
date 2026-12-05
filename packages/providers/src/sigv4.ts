import { execFile } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { promisify } from "node:util";
import { ProviderError, type SignedAuthentication } from "./profile.ts";

type SigningCredentials = { accessKeyId: string; secretAccessKey: string; sessionToken?: string };
const run = promisify(execFile);
const hash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const hmac = (key: string | Uint8Array, value: string) => createHmac("sha256", key).update(value, "utf8").digest();
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function signRequest(url: URL, method: string, headers: Headers, body: string, auth: SignedAuthentication, credentials: SigningCredentials, now = new Date()): void {
  const time = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const day = time.slice(0, 8);
  const payload = hash(body);
  headers.set("x-amz-date", time);
  headers.set("x-amz-content-sha256", payload);
  if (credentials.sessionToken) headers.set("x-amz-security-token", credentials.sessionToken);
  const values = new Map<string, string>([["host", url.host]]);
  for (const [name, value] of headers.entries()) {
    if (name === "content-type" || name.startsWith("x-amz-")) values.set(name, value.trim().replace(/\s+/g, " "));
  }
  const keys = [...values.keys()].sort(order);
  const canonicalHeaders = keys.map(key => key + ":" + values.get(key) + "\n").join("");
  const signed = keys.join(";");
  const query = [...url.searchParams.entries()].map(([k, v]) => [encode(k), encode(v)] as const)
    .sort(([ak, av], [bk, bv]) => order(ak, bk) || order(av, bv)).map(([k, v]) => k + "=" + v).join("&");
  const canonical = [method, url.pathname.split("/").map(encode).join("/") || "/", query, canonicalHeaders, signed, payload].join("\n");
  const scope = [day, auth.region, auth.service, "aws4_request"].join("/");
  const toSign = ["AWS4-HMAC-SHA256", time, scope, hash(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac("AWS4" + credentials.secretAccessKey, day), auth.region), auth.service), "aws4_request");
  const signature = createHmac("sha256", key).update(toSign).digest("hex");
  headers.set("authorization", "AWS4-HMAC-SHA256 Credential=" + credentials.accessKeyId + "/" + scope + ", SignedHeaders=" + signed + ", Signature=" + signature);
}

// Resolve only the explicitly selected local profile (including an existing SSO session).
// Credentials remain in memory and are never printed or persisted by this transport.
export async function authenticateSignedRequest(url: URL, method: string, headers: Headers, body: string, auth: SignedAuthentication, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const env: NodeJS.ProcessEnv = { ...process.env, AWS_PAGER: "", AWS_CLI_AUTO_PROMPT: "off" };
  delete env.AWS_ACCESS_KEY_ID;
  delete env.AWS_SECRET_ACCESS_KEY;
  delete env.AWS_SESSION_TOKEN;
  delete env.AWS_SECURITY_TOKEN;
  try {
    const result = await run("aws", ["configure", "export-credentials", "--profile", auth.profile, "--format", "process"], {
      env, encoding: "utf8", timeout: 30000, maxBuffer: 65536, windowsHide: true, signal,
    });
    const data = JSON.parse(result.stdout) as Record<string, unknown>;
    if (data.Version !== 1 || typeof data.AccessKeyId !== "string" || !/^[A-Za-z0-9]+$/.test(data.AccessKeyId) ||
      typeof data.SecretAccessKey !== "string" || !data.SecretAccessKey || /[\x00-\x20\x7f]/.test(data.SecretAccessKey) ||
      (data.SessionToken !== undefined && (typeof data.SessionToken !== "string" || !data.SessionToken || /[\x00-\x20\x7f]/.test(data.SessionToken))) ||
      (data.Expiration !== undefined && (typeof data.Expiration !== "string" || !(Date.parse(data.Expiration) > Date.now())))) {
      throw new Error("Invalid credentials");
    }
    signRequest(url, method, headers, body, auth, { accessKeyId: data.AccessKeyId, secretAccessKey: data.SecretAccessKey, sessionToken: data.SessionToken as string | undefined });
  } catch {
    signal.throwIfAborted();
    throw new ProviderError("No se obtuvieron credenciales del perfil firmado. Verifica AWS CLI y la sesión SSO del perfil elegido.", "access");
  }
}
