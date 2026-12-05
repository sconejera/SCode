import { realpathSync } from "node:fs";
import { isObject, type Json, type JsonObject } from "../../core/src/contracts.ts";
import { runPiped } from "../../platform/src/process.ts";
import { limitedText, trustedEndpoint } from "./mcp.ts";

interface HookBase {
  id: string;
  event: string;
  matcher?: string;
  timeoutMs?: number;
  once?: boolean;
  onFailure?: "block" | "continue";
}
export type HookConfig = HookBase & (
  | { transport: "command"; argv: readonly [string, ...string[]] }
  | { transport: "command"; command: string; shell: "bash" | "powershell" }
  | { transport: "http"; url: string; tokenEnv?: string }
);
export interface HookResult {
  denied: boolean;
  ask: boolean;
  reason?: string;
  context: string[];
  errors: string[];
}

const blockable = new Set(["Setup", "UserPromptSubmit", "PreToolUse", "PreToolBatch", "PostToolBatch", "PermissionRequest",
  "PreSkillShellCommand", "TaskCreated", "TaskCompleted", "Stop", "SubagentStop", "TeammateIdle", "ConfigChange", "WorktreeCreate", "WorktreeRemove", "Elicitation", "ElicitationResult"]);

function safeString(str: string): string {
  return str.replace(/(?:\bBearer\s+[\w.-]+|\b(?:sk-(?:proj-)?|gh[pousr]_|github_pat_|xox[baprs]-|AKIA|AIza)[\w-]{12,}|(?:api[_-]?key|password|secret|access[_-]?token)\s*[:=]\s*[^\s"'&]+)/gi, "[redacted]").slice(0, 8192);
}

function redact(value: Json, depth = 0): Json {
  if (depth > 8) return null;
  if (typeof value === "string") return safeString(value);
  if (Array.isArray(value)) return value.slice(0, 128).map((item) => redact(item, depth + 1));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).slice(0, 128).map(([key, item]) => [
    key, /authorization|(?:api|access|private)[_-]?key|password|secret|token|base64|^env$/i.test(key) ? "[redacted]" : redact(item, depth + 1),
  ]));
  return value;
}

function commandOf(hook: Extract<HookConfig, { transport: "command" }>): readonly [string, ...string[]] {
  if ("argv" in hook) {
    if (!Array.isArray(hook.argv) || !hook.argv[0] || hook.argv.some((arg) => typeof arg !== "string" || arg.includes("\0"))) {
      throw new Error("Comando de hook inválido.");
    }
    return hook.argv;
  }
  if (typeof hook.command !== "string" || !hook.command.trim() || hook.command.length > 8192) throw new Error("Comando de hook inválido.");
  return hook.shell === "powershell" ? ["pwsh", "-NoProfile", "-NonInteractive", "-Command", hook.command] : ["bash", "-c", hook.command];
}

export class HookRunner {
  private readonly root: string;
  private readonly used = new Set<string>();
  constructor(private readonly configs: readonly HookConfig[], options: { approved: boolean; root: string }) {
    if (!options.approved && configs.length) throw new Error("Los hooks requieren aprobación de su configuración.");
    this.root = realpathSync(options.root);
    if (new Set(configs.map((item) => item.id)).size !== configs.length || configs.length > 128 ||
      configs.some((item) => !/^[A-Za-z0-9_.-]{1,64}$/.test(item.id) || !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(item.event))) {
      throw new Error("Configuración de hooks inválida.");
    }
  }

  async run(event: string, payload: JsonObject, signal?: AbortSignal): Promise<HookResult> {
    const outcome: HookResult = { denied: false, ask: false, context: [], errors: [] };
    const target = typeof payload.tool_name === "string" ? payload.tool_name : typeof payload.matcher === "string" ? payload.matcher : event;
    const input = JSON.stringify({ ...redact(payload) as JsonObject, hook_event_name: event, cwd: this.root });
    if (Buffer.byteLength(input) > 256 * 1024) throw new Error("El evento de hook excede el límite de entrada.");
    for (const hook of this.configs) {
      signal?.throwIfAborted();
      if (hook.event !== event || this.used.has(hook.id)) continue;
      if (hook.matcher && !hook.matcher.split("|").some((pattern) => new Bun.Glob(pattern.trim()).match(target))) continue;
      if (hook.once) this.used.add(hook.id);
      const timeout = hook.timeoutMs ?? 10000;
      if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 120000) throw new Error("Timeout de hook inválido.");
      const combined = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout);
      let code = 0;
      let output = "";
      let stderr = "";
      try {
        if (hook.transport === "http") {
          const headers = new Headers({ "content-type": "application/json" });
          if (hook.tokenEnv) {
            if (!/^[A-Za-z_][\w]*$/.test(hook.tokenEnv)) throw new Error("Referencia de token inválida.");
            const token = process.env[hook.tokenEnv];
            if (!token) throw new Error("Token del hook ausente.");
            headers.set("authorization", "Bearer " + token);
          }
          const response = await fetch(trustedEndpoint(hook.url), { method: "POST", headers, body: input, signal: combined, redirect: "error" });
          if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            throw new Error("El hook HTTP respondió " + response.status + ".");
          }
          output = await limitedText(response, 128 * 1024);
        } else {
          const result = await runPiped({ argv: commandOf(hook), cwd: this.root, timeoutMs: timeout, maxOutputBytes: 128 * 1024, stdin: input, signal: combined });
          if (!result.outputDrained || result.stopReason !== null || result.exitCode === null) throw new Error("El hook no completó su salida.");
          code = result.exitCode;
          output = result.stdout;
          stderr = result.stderr;
        }
        let data: JsonObject = {};
        if (output.trim().startsWith("{")) {
          try {
            const parsed: unknown = JSON.parse(output);
            if (!isObject(parsed)) throw new Error("La respuesta estructurada del hook no es un objeto.");
            data = parsed;
          } catch (error) {
            if (code !== 2 || !blockable.has(event)) throw error;
          }
        } else if (output.trim() && hook.transport === "http") {
          throw new Error("El hook HTTP no devolvió JSON.");
        }
        const specific = isObject(data.hookSpecificOutput) ? data.hookSpecificOutput : {};
        if (typeof specific.hookEventName === "string" && specific.hookEventName !== event) throw new Error("La respuesta del hook pertenece a otro evento.");
        const reason = [specific.permissionDecisionReason, data.reason, data.stopReason, stderr].find((part) => typeof part === "string" && part.trim());
        if (blockable.has(event) && (code === 2 || data.continue === false || data.decision === "block" || specific.permissionDecision === "deny")) {
          outcome.denied = true;
          outcome.reason = typeof reason === "string" ? safeString(reason) : "El hook bloqueó la acción.";
          return outcome;
        }
        if (code !== 0 && code !== 2) throw new Error("El hook terminó con código " + code + ".");
        if (blockable.has(event) && specific.permissionDecision === "ask") outcome.ask = true;
        for (const text of [data.systemMessage, specific.additionalContext, code === 2 ? stderr : undefined]) {
          if (typeof text === "string" && text.trim()) outcome.context.push(safeString(text));
        }
      } catch (error) {
        signal?.throwIfAborted();
        const reason = "Hook " + hook.id + ": " + safeString(error instanceof Error ? error.message : "fallo.");
        outcome.errors.push(reason);
        if (hook.onFailure === "block" && blockable.has(event)) {
          outcome.denied = true;
          outcome.reason = reason;
          return outcome;
        }
      }
    }
    return outcome;
  }
}
