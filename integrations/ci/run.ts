import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { appendFile } from "node:fs/promises";

type ResultStatus = "achieved" | "partial" | "blocked" | "cancelled" | "unverified" | "error";
export type CheckResult = {
  schemaVersion: 1;
  status: ResultStatus;
  sessionId: string | null;
  turnId: string | null;
  exitCode: number | null;
  toolsFinished: number;
};
type Env = NodeJS.ProcessEnv;
const outcomes: readonly string[] = ["achieved", "partial", "blocked", "cancelled", "unverified"];
const safeId = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);

export async function collectCheck(lines: AsyncIterable<string>, exited: Promise<number>): Promise<CheckResult> {
  const result: CheckResult = { schemaVersion: 1, status: "error", sessionId: null, turnId: null, exitCode: null, toolsFinished: 0 };
  let final = false;
  let invalid = false;
  for await (const line of lines) {
    if (!line.trim()) continue;
    if (line.length > 8_000_000) { invalid = true; continue; }
    try {
      const event = JSON.parse(line);
      if (!event || event.schemaVersion !== 1 || typeof event.type !== "string" || !safeId(event.sessionId) || !safeId(event.turnId)) {
        invalid = true;
        continue;
      }
      if (result.turnId === null && (event.type === "turn.queued" || event.type === "turn.started")) {
        result.turnId = event.turnId;
        result.sessionId = event.sessionId;
      }
      if (event.turnId !== result.turnId || event.sessionId !== result.sessionId) continue;
      if (event.type === "tool.finished") result.toolsFinished++;
      if (event.type === "turn.finished") {
        if (final || !outcomes.includes(event.payload?.status)) invalid = true;
        else { result.status = event.payload.status as ResultStatus; final = true; }
      }
    } catch { invalid = true; }
  }
  result.exitCode = await exited;
  if (result.exitCode === 130) result.status = "cancelled";
  else if (invalid || !final || (result.exitCode === 0) !== (result.status === "achieved") || ![0, 3].includes(result.exitCode)) {
    result.status = "error";
  }
  return result;
}

const validSha = (value: string | undefined): string => {
  if (!value || !/^[\da-f]{40,64}$/i.test(value)) throw new Error("SHA del commit ausente o inválido.");
  return value;
};

function httpsBase(value: string | undefined): string {
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search) throw new Error("La API de CI requiere una URL HTTPS sin credenciales.");
  return url.href.replace(/\/+$/, "");
}

export function checkPublisher(env: Env) {
  const mode = env.SCODE_CI_PUBLISH ?? "none";
  if (mode === "none") return undefined;
  const token = env.SCODE_CI_PUBLISH_TOKEN;
  if (!token || /[\x00-\x20\x7f]/.test(token)) throw new Error("Falta una credencial de publicación de CI válida.");
  const name = "SCode";
  const summary = (result: CheckResult) => `Estado del objetivo: ${result.status}. Herramientas completadas: ${result.toolsFinished}.`;
  let build: (result: CheckResult) => { url: string; headers: Record<string, string>; body: object };
  if (mode === "github-status" || mode === "github-check") {
    const repo = env.GITHUB_REPOSITORY;
    if (!repo || !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repo) || repo.split("/").some((part) => part === "." || part === "..")) {
      throw new Error("GITHUB_REPOSITORY inválido.");
    }
    const sha = validSha(env.SCODE_CI_HEAD_SHA ?? env.GITHUB_SHA);
    const base = `${httpsBase(env.GITHUB_API_URL ?? "https://api.github.com")}/repos/${repo}`;
    build = (result) => ({
      url: mode === "github-check" ? `${base}/check-runs` : `${base}/statuses/${sha}`,
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" },
      body: mode === "github-check"
        ? { name, head_sha: sha, status: "completed", conclusion: result.status === "achieved" ? "success" : result.status === "cancelled" ? "cancelled" : "failure",
            output: { title: name, summary: summary(result) } }
        : { context: name, state: result.status === "achieved" ? "success" : result.status === "error" ? "error" : "failure", description: summary(result) },
    });
  } else if (mode === "gitlab-status") {
    const id = env.CI_PROJECT_ID;
    const pipeline = env.CI_PIPELINE_ID;
    if (!id || !/^\d+$/.test(id) || (pipeline && !/^\d+$/.test(pipeline))) throw new Error("Proyecto o pipeline GitLab inválidos.");
    const sha = validSha(env.SCODE_CI_HEAD_SHA ?? env.CI_COMMIT_SHA);
    const base = httpsBase(env.CI_API_V4_URL);
    build = (result) => ({
      url: `${base}/projects/${id}/statuses/${sha}`,
      headers: { "private-token": token },
      body: { name, state: result.status === "achieved" ? "success" : result.status === "cancelled" ? "canceled" : "failed",
        description: summary(result), ...(pipeline ? { pipeline_id: Number(pipeline) } : {}) },
    });
  } else throw new Error("Publicación admitida: none, github-status, github-check o gitlab-status.");
  return async (result: CheckResult, send: (input: string, init: RequestInit) => Promise<Response> = fetch) => {
    const request = build(result);
    const response = await send(request.url, {
      method: "POST", headers: { ...request.headers, "content-type": "application/json" },
      body: JSON.stringify(request.body), redirect: "error", signal: AbortSignal.timeout(15000),
    });
    void response.body?.cancel().catch(() => {});
    if (!response.ok) throw new Error(`La API de CI rechazó la publicación (HTTP ${response.status}).`);
  };
}

async function run(env: Env): Promise<number> {
  const objective = env.SCODE_CI_OBJECTIVE?.trim();
  if (!objective || objective.length > 64000) throw new Error("Configura SCODE_CI_OBJECTIVE en el pipeline de confianza.");
  const root = env.SCODE_CI_WORKSPACE ?? env.GITHUB_WORKSPACE ?? env.CI_PROJECT_DIR ?? process.cwd();
  const args = [env.SCODE_CI_EXECUTABLE || "scode", "run", "--workspace", root, "--format", "ndjson"];
  if (env.SCODE_CI_PROFILE) args.push("--profile", env.SCODE_CI_PROFILE);
  if (env.SCODE_CI_DATA_DIR) args.push("--data-dir", env.SCODE_CI_DATA_DIR);
  for (const rule of (env.SCODE_CI_ALLOW ?? "").split(/[,\s]+/).filter(Boolean)) {
    if (!/^[\w.-]{1,128}$/.test(rule)) throw new Error("Regla SCODE_CI_ALLOW inválida.");
    args.push("--allow", rule);
  }
  args.push("--", objective);
  const publish = checkPublisher(env);
  const childEnv = { ...env };
  delete childEnv.SCODE_CI_PUBLISH_TOKEN;
  delete childEnv.GITHUB_TOKEN;
  delete childEnv.CI_JOB_TOKEN;
  delete childEnv.GITLAB_TOKEN;
  const cancel = new AbortController();
  const abort = () => cancel.abort();
  process.on("SIGTERM", abort);
  process.on("SIGINT", abort);
  try {
    const proc = Bun.spawn(args, { cwd: root, env: childEnv, stdin: "ignore", stdout: "pipe", stderr: "ignore",
      signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(1_800_000)]) });
    const lines = createInterface({ input: Readable.fromWeb(proc.stdout) });
    const result = await collectCheck(lines, proc.exited);
    const resultPath = env.SCODE_CI_RESULT ?? "scode-ci-result.json";
    await Bun.write(resultPath, JSON.stringify(result, null, 2) + "\n");
    if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, `status=${result.status}\nsession=${result.sessionId ?? ""}\n`);
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, "## SCode\n\nEstado: " + result.status + "\n\nHerramientas completadas: " + result.toolsFinished + "\n");
    console.log(JSON.stringify(result));
    if (publish) await publish(result);
    return result.status === "achieved" ? 0 : result.status === "cancelled" ? 130 : result.status === "error" ? 1 : 3;
  } finally {
    process.removeListener("SIGTERM", abort);
    process.removeListener("SIGINT", abort);
  }
}

if (import.meta.main) {
  try { process.exitCode = await run(process.env); }
  catch (error) {
    console.error(`SCode CI: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
