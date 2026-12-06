import { join } from "node:path";
import type { Json, JsonObject, Tool, ToolResult } from "../../core/src/contracts.ts";
import { startTerminal } from "../../platform/src/process.ts";
import { workspacePath } from "./filesystem.ts";

type Terminal = ReturnType<typeof startTerminal>;
type TerminalSession = {
  terminal: Terminal;
  output: string;
  start: number;
  owner: string;
  cwd: string;
  program: string;
  cols: number;
  rows: number;
  createdAt: string;
  result?: Json;
};
const maxHistory = 64_000;

function integer(value: Json | undefined, label: string, fallback: number, min: number, max: number): number {
  const supplied = value ?? fallback;
  if (typeof supplied !== "number" || !Number.isSafeInteger(supplied) || supplied < min || supplied > max) {
    throw new Error("Valor fuera de límite: " + label);
  }
  return supplied;
}

function defaultShell(): [string, ...string[]] {
  if (process.platform !== "win32") return [process.env.SHELL || "/bin/sh", "-i"];
  const windows = process.env.SystemRoot ?? "C:\\Windows";
  return [Bun.which("pwsh") ?? join(windows, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), "-NoLogo", "-NoProfile"];
}

export function createTerminalTools() {
  const sessions = new Map<string, TerminalSession>();
  const info = (id: string, session: TerminalSession): JsonObject => ({
    id, sessionId: id, cwd: session.cwd, shell: session.program, cols: session.cols, rows: session.rows,
    createdAt: session.createdAt, pid: session.terminal.pid, status: session.result ?? null,
  });

  function output(session: TerminalSession, after: number): JsonObject {
    const end = session.start + session.output.length;
    if (after > end) throw new Error("El cursor supera la salida disponible.");
    return { output: session.output.slice(Math.max(after - session.start, 0)), after: end,
      truncated: after < session.start, status: session.result ?? null };
  }

  const tool: Tool = {
    name: "terminal", effect: "process",
    description: "Abre y controla una PTY del host, con entrada, lectura por cursor, tamaño y cancelación. El proceso no está aislado del SO.",
    schema: {
      type: "object", required: ["action"], additionalProperties: false,
      properties: {
        action: { enum: ["open", "read", "send", "resize", "close", "list", "info", "signal"] },
        id: { type: "string", maxLength: 64 }, cwd: { type: "string", maxLength: 1024 },
        program: { type: "string", minLength: 1, maxLength: 1024 },
        argv: { type: "array", maxItems: 128, items: { type: "string", maxLength: 8192 } },
        data: { type: "string", maxLength: 4000 }, after: { type: "integer", minimum: 0 },
        cols: { type: "integer", minimum: 1, maximum: 400 }, rows: { type: "integer", minimum: 1, maximum: 200 },
        signal: { type: "string", enum: ["SIGINT", "SIGTERM", "SIGKILL"] },
        env: { type: "object", additionalProperties: { type: "string" } },
        timeoutMs: { type: "integer", minimum: 1, maximum: 2_147_483_647 },
      },
    },
    async run(args, context): Promise<ToolResult> {
      context.signal.throwIfAborted();
      if (args.action === "list") {
        return { ok: true, output: Array.from(sessions)
          .filter(([, session]) => session.owner === context.sessionId)
          .map(([id, session]) => info(id, session)) };
      }
      if (args.action === "open") {
        let argv = defaultShell();
        if (typeof args.program === "string") {
          const parameters = args.argv ?? [];
          if (!Array.isArray(parameters) || !parameters.every((value) => typeof value === "string")) {
            throw new Error("argv requiere argumentos separados.");
          }
          argv = [args.program, ...parameters];
        }
        const id = crypto.randomUUID();
        const decoder = new TextDecoder();
        const cwd = workspacePath(context.root, typeof args.cwd === "string" ? args.cwd : ".");
        const cols = integer(args.cols, "cols", 80, 1, 400);
        const rows = integer(args.rows, "rows", 24, 1, 200);
        let env: Record<string, string> | undefined;
        if (args.env !== undefined) {
          if (!args.env || typeof args.env !== "object" || Array.isArray(args.env)
            || !Object.values(args.env).every((value) => typeof value === "string")) {
            throw new Error("env debe contener variables de texto.");
          }
          env = args.env as Record<string, string>;
        }
        let text = "";
        let start = 0;
        let entry: TerminalSession | undefined;
        function append(value: string) {
          text += value;
          if (text.length > maxHistory) {
            start += text.length - maxHistory;
            text = text.slice(-maxHistory);
          }
          if (entry) {
            entry.output = text;
            entry.start = start;
          }
        }
        const terminal = startTerminal({
          argv, cwd, env, timeoutMs: integer(args.timeoutMs, "timeoutMs", 2_147_483_647, 1, 2_147_483_647),
          signal: context.signal, cols, rows,
          onData: (bytes) => append(decoder.decode(bytes, { stream: true })),
        });
        entry = { terminal, output: text, start, owner: context.sessionId, cwd, program: argv[0], cols, rows,
          createdAt: new Date().toISOString() };
        sessions.set(id, entry);
        const active = entry;
        void terminal.finished.then((result) => {
          append(decoder.decode());
          active.result = result;
        }).catch((error: unknown) => {
          active.result = { error: error instanceof Error ? error.message : String(error) };
        });
        return { ok: true, output: { ...info(id, entry), ...output(entry, 0) } };
      }

      const id = typeof args.id === "string" ? args.id : "";
      const session = sessions.get(id);
      if (!session || session.owner !== context.sessionId) throw new Error("No existe ese terminal en la sesión.");
      if (args.action === "info") return { ok: true, output: info(id, session) };
      if (args.action === "read") {
        return { ok: true, output: { id, ...output(session, integer(args.after, "after", 0, 0, Number.MAX_SAFE_INTEGER)) } };
      }
      if (args.action === "close") {
        session.terminal.cancel();
        const result = await session.terminal.finished;
        sessions.delete(id);
        return { ok: result.exitCode !== null && result.termination !== "failed", output: { id, ...output(session, 0), status: result } };
      }
      if (session.result !== undefined) throw new Error("El terminal ya terminó.");
      if (args.action === "resize") {
        const cols = integer(args.cols, "cols", session.cols, 1, 400);
        const rows = integer(args.rows, "rows", session.rows, 1, 200);
        session.terminal.resize(cols, rows);
        session.cols = cols;
        session.rows = rows;
      } else if (args.action === "send" && typeof args.data === "string") {
        session.terminal.write(args.data);
      } else if (args.action === "signal" && (args.signal === "SIGINT" || args.signal === "SIGTERM" || args.signal === "SIGKILL")) {
        session.terminal.signal(args.signal);
      } else {
        throw new Error("Acción de terminal no válida.");
      }
      return { ok: true, output: { id } };
    },
  };
  return {
    tools: [tool],
    async close() {
      for (const { terminal } of sessions.values()) terminal.cancel();
      await Promise.allSettled(Array.from(sessions.values(), ({ terminal }) => terminal.finished));
      sessions.clear();
    },
  };
}
