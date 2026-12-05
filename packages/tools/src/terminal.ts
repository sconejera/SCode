import { join } from "node:path";
import type { Json, JsonObject, Tool, ToolResult } from "../../core/src/contracts.ts";
import { startTerminal } from "../../platform/src/process.ts";
import { workspacePath } from "./filesystem.ts";

type Terminal = ReturnType<typeof startTerminal>;
type TerminalSession = {
  terminal: Terminal;
  output: string;
  start: number;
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
        action: { enum: ["open", "read", "send", "resize", "close"] },
        id: { type: "string", maxLength: 64 }, cwd: { type: "string", maxLength: 1024 },
        program: { type: "string", minLength: 1, maxLength: 1024 },
        argv: { type: "array", maxItems: 128, items: { type: "string", maxLength: 8192 } },
        data: { type: "string", maxLength: 4000 }, after: { type: "integer", minimum: 0 },
        cols: { type: "integer", minimum: 1, maximum: 400 }, rows: { type: "integer", minimum: 1, maximum: 200 },
      },
    },
    async run(args, context): Promise<ToolResult> {
      context.signal.throwIfAborted();
      if (args.action === "open") {
        for (const [id, entry] of sessions) if (entry.result !== undefined) sessions.delete(id);
        if (sessions.size >= 4) throw new Error("Se alcanzó el límite de terminales de esta sesión.");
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
          argv, cwd: workspacePath(context.root, typeof args.cwd === "string" ? args.cwd : "."),
          timeoutMs: 600_000, signal: context.signal,
          cols: integer(args.cols, "cols", 80, 1, 400), rows: integer(args.rows, "rows", 24, 1, 200),
          onData: (bytes) => append(decoder.decode(bytes, { stream: true })),
        });
        entry = { terminal, output: text, start };
        sessions.set(id, entry);
        const active = entry;
        void terminal.finished.then((result) => {
          append(decoder.decode());
          active.result = result;
        }).catch((error: unknown) => {
          active.result = { error: error instanceof Error ? error.message : String(error) };
        });
        return { ok: true, output: { id, ...output(entry, 0) } };
      }

      const id = typeof args.id === "string" ? args.id : "";
      const session = sessions.get(id);
      if (!session) throw new Error("No existe ese terminal en la sesión.");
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
        session.terminal.resize(integer(args.cols, "cols", 80, 1, 400), integer(args.rows, "rows", 24, 1, 200));
      } else if (args.action === "send" && typeof args.data === "string") {
        session.terminal.write(args.data);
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
