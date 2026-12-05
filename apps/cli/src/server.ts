import { timingSafeEqual } from "node:crypto";
import { parseArgs } from "node:util";
import { dataDirectory } from "@scode/platform/data-dir";
import { openState } from "@scode/storage";
import { isObject, type EngineEvent, type JsonObject } from "../../../packages/core/src/contracts.ts";
import { Journal } from "../../../packages/core/src/journal.ts";
import { runCommand, type CommandClient } from "./developer.ts";
import { selectProfile } from "./profiles.ts";
import { webPage, webScript } from "./web-ui.ts";

interface Frame { cursor: number; type: string; data: unknown }
interface Job {
  id: string;
  events: Frame[];
  cursor: number;
  status: "running" | "finished";
  sessionId?: string;
  createdAt: string;
  abort: AbortController;
  done: Promise<void>;
  approvals: Map<string, (allow: boolean) => void>;
}

const requestOptions = {
  workspace: { type: "string" },
  profile: { type: "string" },
  "data-dir": { type: "string" },
  host: { type: "string" },
  port: { type: "string" },
  cert: { type: "string" },
  key: { type: "string" },
  browser: { type: "boolean" },
  allow: { type: "string", multiple: true },
  routines: { type: "boolean" },
} as const;

const hash = (value: string) => new Bun.CryptoHasher("sha256").update(value).digest();
const safeHeaders = {
  "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};

export async function serveCommand(args: string[]) {
  const { values } = parseArgs({ args, options: requestOptions });
  const directory = dataDirectory(values["data-dir"]);
  const profile = selectProfile(directory, values.profile);
  const operator = process.env.SCODE_SERVER_TOKEN;
  if (!operator || operator.length < 32) throw new Error("Configura SCODE_SERVER_TOKEN con un secreto de al menos 32 caracteres.");
  const operatorHash = hash(operator);
  const hostname = values.host ?? "127.0.0.1";
  const port = Number(values.port ?? 7063);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Puerto inválido.");
  if ((!values.cert || !values.key) && hostname !== "127.0.0.1") throw new Error("Una interfaz remota requiere --cert y --key TLS.");
  const state = openState(directory);
  const workspace = state.register(values.workspace ?? process.cwd());
  const journal = new Journal(state.db);
  const jobs = new Map<string, Job>();
  const options = ["--data-dir", directory, "--workspace", workspace.root, "--profile", profile.id, "--format", "ndjson",
    ...(values.browser ? ["--browser"] : []), ...(values.allow ?? []).flatMap((rule) => ["--allow", rule])];
  const stop = new AbortController();

  function validSession(id: string) {
    try {
      const session = journal.session(id);
      return session.workspace_id === workspace.id ? session : undefined;
    } catch { return undefined; }
  }

  function createJob(objective: string, resume?: string, routine = false) {
    if ([...jobs.values()].filter((item) => item.status === "running").length >= 3) throw new Error("No hay cupos de ejecución.");
    while (jobs.size >= 64) {
      const completed = [...jobs.values()].find((job) => job.status === "finished");
      if (!completed) break;
      jobs.delete(completed.id);
    }
    const job: Job = {
      id: crypto.randomUUID(), events: [], cursor: 0, status: "running", sessionId: resume,
      createdAt: new Date().toISOString(), abort: new AbortController(), approvals: new Map(), done: Promise.resolve(),
    };
    jobs.set(job.id, job);
    const append = (type: string, data: unknown) => {
      if (job.events.length >= 512) job.events.shift();
      job.events.push({ cursor: ++job.cursor, type, data });
    };
    const client: CommandClient = {
      signal: AbortSignal.any([job.abort.signal, stop.signal]),
      emit: append,
      event(event: EngineEvent) { job.sessionId ??= event.sessionId; append(event.type, event); },
      approve: routine ? undefined : ({ call, tool, digest, signal }) => {
        const question = crypto.randomUUID();
        return new Promise<boolean>((resolve) => {
          const resolvePermission = (allow: boolean) => {
            job.approvals.delete(question);
            signal.removeEventListener("abort", abort);
            resolve(allow);
          };
          const abort = () => resolvePermission(false);
          job.approvals.set(question, resolvePermission);
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted) abort();
          else append("approval.requested", { question, tool: tool.name, args: call.args, digest });
        });
      },
    };
    job.done = runCommand([resume ? "resume" : "run", ...options, "--", ...(resume ? [resume] : []), ...(objective ? [objective] : [])], client)
      .then((exitCode) => { append("job.finished", { exitCode, sessionId: job.sessionId }); })
      .catch((error: unknown) => { append("job.failed", { message: error instanceof Error ? error.message : String(error) }); })
      .finally(() => { job.status = "finished"; });
    return job;
  }

  const response = (status: number, data: unknown) => Response.json(data, { status, headers: safeHeaders });
  const publicJob = ({ id, status, sessionId, createdAt }: Job) => ({ id, status, sessionId, createdAt });
  const fullSession = (id: string) => ({ session: validSession(id), messages: journal.history(id), events: journal.events(id) });
  const shareLookup = state.db.query<{session_id:string}, [string, number, string]>(
    "SELECT sh.session_id FROM shared_session sh JOIN session s ON s.id=sh.session_id WHERE sh.digest=? AND sh.expires_at>? AND s.workspace_id=?");
  const routineTimer = values.routines ? setInterval(() => {
    if (stop.signal.aborted || [...jobs.values()].filter((job) => job.status === "running").length >= 3) return;
    try {
      const now = Date.now();
      const routine = state.db.query<{id:string;objective:string}, [string, number]>(
        "UPDATE routine SET next_due=?2+interval_ms WHERE id=(SELECT id FROM routine WHERE workspace_id=?1 AND next_due<=?2 ORDER BY next_due LIMIT 1) RETURNING id,objective",
      ).get(workspace.id, now);
      if (routine) createJob(routine.objective, undefined, true);
    } catch (error) {
      process.stderr.write("Rutina: " + (error instanceof Error ? error.message : String(error)) + "\n");
    }
  }, 5000) : undefined;

  const server = Bun.serve({
    hostname, port, maxRequestBodySize: 96_000,
    tls: values.cert && values.key ? { cert: Bun.file(values.cert), key: Bun.file(values.key) } : undefined,
    async fetch(request) {
      const url = new URL(request.url);
      const parts = url.pathname.split("/").filter(Boolean);
      if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/ui.js")) {
        return new Response(url.pathname === "/" ? webPage : webScript,
          { headers: { ...safeHeaders, "content-type": url.pathname === "/" ? "text/html; charset=utf-8" : "text/javascript; charset=utf-8" } });
      }
      const key = request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,8192})$/)?.[1];
      if (!key || parts[0] !== "v1") return response(401, { error: "Autenticación requerida." });
      const digest = hash(key);
      const [, collection, id, action] = parts;
      if (!timingSafeEqual(digest, operatorHash)) {
        const shared = shareLookup.get(digest.toString("hex"), Date.now(), workspace.id);
        return shared && request.method === "GET" && url.pathname === "/v1/sessions/" + shared.session_id
          ? response(200, fullSession(shared.session_id)) : response(403, { error: "Acceso denegado." });
      }
      let body: JsonObject = {};
      if (request.method === "POST") {
        if (!request.headers.get("content-type")?.startsWith("application/json")) return response(415, { error: "Se requiere JSON." });
        try {
          const value: unknown = await request.json();
          if (!isObject(value)) return response(400, { error: "Solicitud inválida." });
          body = value;
        } catch { return response(400, { error: "JSON inválido." }); }
      }
      try {
        if (collection === "jobs") {
          if (request.method === "GET" && !id) return response(200, [...jobs.values()].map(publicJob));
          if (request.method === "POST" && !id) {
            const objective = typeof body.objective === "string" ? body.objective.trim() : "";
            const resume = typeof body.resume === "string" ? body.resume : undefined;
            if ((!objective && !resume) || objective.length > 64000 || (resume && !validSession(resume))) return response(400, { error: "Objetivo o sesión inválidos." });
            return response(202, publicJob(createJob(objective, resume)));
          }
          const job = id && jobs.get(id);
          if (!job) return response(404, { error: "Ejecución no encontrada." });
          if (request.method === "GET") {
            const after = Number(url.searchParams.get("after") ?? 0);
            if (!Number.isSafeInteger(after) || after < 0) return response(400, { error: "Cursor inválido." });
            return response(200, { ...publicJob(job), events: job.events.filter((event) => event.cursor > after),
              cursor: job.cursor, truncated: !!job.events[0] && job.events[0].cursor > after + 1 });
          }
          if (request.method === "POST" && action === "cancel") {
            job.abort.abort();
            return response(202, { id });
          }
          if (request.method === "POST" && action === "permission" && typeof body.question === "string" && typeof body.allow === "boolean") {
            const decision = job.approvals.get(body.question);
            if (!decision) return response(409, { error: "El permiso ya no está pendiente." });
            decision(body.allow);
            return response(200, { id, allowed: body.allow });
          }
        } else if (collection === "sessions") {
          if (request.method === "GET" && !id) return response(200, journal.list(workspace.id));
          if (!id || !validSession(id)) return response(404, { error: "Sesión no encontrada." });
          if (request.method === "GET" && !action) return response(200, fullSession(id));
          if (request.method === "POST" && action === "share") {
            const ttl = typeof body.minutes === "number" ? body.minutes : 60;
            if (!Number.isInteger(ttl) || ttl < 1 || ttl > 1440) return response(400, { error: "Duración de acceso inválida." });
            const token = crypto.randomUUID() + crypto.randomUUID();
            const expires = Date.now() + ttl * 60000;
            state.db.query("INSERT INTO shared_session (digest,session_id,expires_at) VALUES (?,?,?)").run(hash(token).toString("hex"), id, expires);
            return response(201, { sessionId: id, token, expires });
          }
          if (request.method === "DELETE" && action === "share") {
            state.db.query("DELETE FROM shared_session WHERE session_id=?").run(id);
            return response(200, { sessionId: id, revoked: true });
          }
        } else if (collection === "routines" && values.routines) {
          if (request.method === "GET") return response(200, state.db.query("SELECT * FROM routine WHERE workspace_id=?").all(workspace.id));
          if (request.method === "DELETE" && id) {
            const result = state.db.query("DELETE FROM routine WHERE id=? AND workspace_id=?").run(id, workspace.id);
            return response(result.changes ? 200 : 404, { id, removed: !!result.changes });
          }
          if (request.method === "POST" && typeof body.objective === "string" && body.objective.trim() && body.objective.length < 8000
              && typeof body.minutes === "number" && Number.isInteger(body.minutes) && body.minutes >= 5 && body.minutes <= 1440) {
            const routineId = crypto.randomUUID();
            const interval = body.minutes * 60000;
            state.db.query("INSERT INTO routine (id,workspace_id,objective,interval_ms,next_due) VALUES (?,?,?,?,?)")
              .run(routineId, workspace.id, body.objective, interval, Date.now() + interval);
            return response(201, { id: routineId });
          }
        }
      } catch (error) {
        return response(409, { error: error instanceof Error ? error.message : String(error) });
      }
      return response(404, { error: "Ruta no encontrada." });
    },
  });
  const interrupt = () => stop.abort();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  process.stderr.write("SCode escucha en " + server.url.origin + "\n");
  try {
    await new Promise<void>((resolve) => stop.signal.addEventListener("abort", () => resolve(), { once: true }));
  } finally {
    clearInterval(routineTimer);
    await server.stop(true);
    await Promise.all([...jobs.values()].map((job) => job.done));
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", interrupt);
    state.close();
  }
  return 0;
}
