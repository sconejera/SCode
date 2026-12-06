import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { dataDirectory } from "@scode/platform/data-dir";
import { openState } from "@scode/storage";
import type { EngineEvent, Outcome, Tool } from "../../../packages/core/src/contracts.ts";
import { delegationTool, type AgentProposal } from "../../../packages/core/src/delegation.ts";
import { runTurn } from "../../../packages/core/src/engine.ts";
import { Journal } from "../../../packages/core/src/journal.ts";
import { SkillLibrary, skillTools, connectMcp, HookRunner, type HookConfig, type McpConfig, type McpConnection } from "../../../packages/extensions/src/index.ts";
import { createAdapter, hasCapability, profileFingerprint, type ProviderProfile } from "../../../packages/providers/src/index.ts";
import { createBrowserTools } from "../../../packages/tools/src/browser.ts";
import { webResearchTools } from "../../../packages/tools/src/web.ts";
import { createTerminalTools } from "../../../packages/tools/src/terminal.ts";
import { restoreFiles, workspaceTools } from "../../../packages/tools/src/workspace.ts";
import { gitTools } from "../../../packages/tools/src/git.ts";
import { extensionCommand, prepareAttachments, remember, taskNotification } from "./features.ts";
import { profileCommand, profileSecret, selectProfile } from "./profiles.ts";

const flags = {
  "data-dir": { type: "string" },
  workspace: { type: "string" },
  profile: { type: "string" },
  "media-profile": { type: "string" },
  "agent-profile": { type: "string", multiple: true },
  criterion: { type: "string", multiple: true },
  format: { type: "string" },
  mode: { type: "string" },
  attach: { type: "string", multiple: true },
  "send-attachments": { type: "boolean" },
  "control-stdin": { type: "boolean" },
  learn: { type: "boolean" },
  extensions: { type: "string" },
  skill: { type: "string", multiple: true },
  browser: { type: "boolean" },
  applied: { type: "boolean" },
} as const;

function instructions(root: string) {
  const path = join(root, "AGENTS.md");
  const info = lstatSync(path, { throwIfNoEntry: false });
  return info?.isFile() && info.size <= 48000 ? readFileSync(path, "utf8") : "";
}

function inputText(positionals: string[], textFromPipe: boolean) {
  if (positionals.length) return Promise.resolve(positionals.join(" "));
  return textFromPipe ? Bun.stdin.text() : Promise.resolve("");
}

export async function developerCommand(args: string[]) {
  return runCommand(args);
}

export interface CommandClient {
  signal: AbortSignal;
  emit(type: string, data: unknown): void;
  event(event: EngineEvent): void;
  profile?: ProviderProfile;
  mediaProfile?: ProviderProfile;
  instructions?: string;
  tools?: readonly string[];
  text?(value: string): void;
  ask?(question: string, signal: AbortSignal): Promise<string>;
  selectAgent?(task: AgentProposal, signal: AbortSignal): Promise<ProviderProfile>;
  browserControl?(resume: (() => void) | undefined): void;
}

export async function runCommand(args: string[], client?: CommandClient) {
  const [command, ...rest] = args;
  const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: flags });
  const directory = dataDirectory(values["data-dir"]);
  const root = values.workspace ?? process.cwd();
  const format = values.format ?? "text";
  if (!["text", "json", "ndjson"].includes(format)) throw new Error("Formato de salida inválido.");
  const emit = client?.emit ?? ((type: string, data: unknown) => console.log(JSON.stringify({ schemaVersion: 1, type, data }, null, format === "json" ? 2 : 0)));
  const signals = new AbortController();
  const onInterrupt = () => signals.abort();
  if (!client) {
    process.on("SIGINT", onInterrupt);
    process.on("SIGTERM", onInterrupt);
  }
  const signal = client?.signal ?? signals.signal;
  try {
    if (command === "profile") {
      if (positionals[0] === "connect" && (client || format !== "text")) throw new Error("La conexión interactiva requiere la terminal local y formato text.");
      emit("profile." + positionals[0], await profileCommand(directory, positionals, signal));
      return 0;
    }
    if (command === "skill" || command === "experience") {
      emit(command + "." + positionals[0], extensionCommand(directory, root, command, positionals));
      return 0;
    }

    const state = openState(directory);
    try {
      const workspace = state.register(root);
      const journal = new Journal(state.db);
      if (command === "tools" && positionals[0] === "list") {
        const terminal = createTerminalTools();
        const browser = createBrowserTools();
        try {
          const library = new SkillLibrary({ root: workspace.root, dataDir: directory });
          emit("tools.list", [...workspaceTools(), ...gitTools(), ...terminal.tools, ...browser.tools,
            ...webResearchTools(), ...skillTools(library)].map(({ name, description, effect }) => ({ name, description, effect })));
        } finally { await Promise.all([browser.close(), terminal.close()]); }
        return 0;
      }
      const bindSession = (id: string | undefined) => {
        if (!id) throw new Error("Indica el ID de la sesión.");
        const selected = journal.session(id);
        if (selected.workspace_id !== workspace.id) throw new Error("La sesión no corresponde al workspace indicado.");
        return selected;
      };
      if (command === "session") {
        const [action, id, ...extra] = positionals;
        if (action === "list") { emit("session.list", journal.list(workspace.id)); return 0; }
        const session = bindSession(id);
        if (action === "export") {
          emit("session.export", { session, messages: journal.history(session.id), events: journal.events(session.id) });
        } else if (action === "fork") {
          emit("session.fork", journal.fork(session.id, cursor(extra[0])));
        } else if (action === "checkpoints") {
          const checkpoints = journal.checkpoints(session.id);
          emit("session.checkpoints", checkpoints.map(({ sequence, entry }) => ({ sequence, path: entry.path, afterHash: entry.afterHash })));
        } else if (action === "restore") {
          const [mode, checkpoint, sequence] = extra;
          if (!["files", "conversation", "both"].includes(mode ?? "")) throw new Error("Usa files, conversation o both.");
          journal.requireIdle(session.id);
          if (mode !== "conversation") {
            const changes = journal.checkpoints(session.id, cursor(checkpoint) ?? 0);
            const result = restoreFiles(workspace.root, changes.map(({ entry }) => entry));
            emit("session.files_restored", result);
            if (result.conflicts.length) return 1;
          }
          if (mode !== "files") {
            if (sequence === undefined) throw new Error("Indica la secuencia conversacional de session export.");
            emit("session.conversation_restored", journal.fork(session.id, cursor(sequence)));
          }
        } else if (action === "reconcile" && extra[0] && extra[1]) {
          emit("session.reconciled", journal.reconcile(session.id, extra[0], extra.slice(1).join(" "), values.applied));
        } else {
          throw new Error("Acción de sesión desconocida.");
        }
        return 0;
      }

      if (!["run", "resume", "chat"].includes(command ?? "")) throw new Error("Comando desconocido. Consulta scode --help.");
      const previous = command === "resume" ? bindSession(positionals.shift()) : undefined;
      const rememberedProfile = previous?.profile_id?.split("|", 1)[0];
      const profile = client?.profile ?? selectProfile(directory, values.profile ?? rememberedProfile);
      if (!profile) throw new Error("Selecciona una conexión y un modelo.");
      const mode = values.mode ?? (command === "chat" ? "plan" : "build");
      if (mode !== "build" && mode !== "plan" && mode !== "orchestrator") throw new Error("Modo de agente inválido.");
      const plan = mode === "plan";
      const profileKey = profile.id + "|" + profileFingerprint(profile);
      const browser = createBrowserTools();
      client?.browserControl?.(() => browser.resume());
      const terminal = createTerminalTools();
      const library = new SkillLibrary({ root: workspace.root, dataDir: directory });
      const servers: McpConnection[] = [];
      const consoleInput = !client && !values["control-stdin"] && process.stdin.isTTY && format === "text"
        ? createInterface({ input: process.stdin, output: process.stderr, terminal: true }) : undefined;
      const controlInput = !client && values["control-stdin"]
        ? createInterface({ input: process.stdin, terminal: false }) : undefined;
      controlInput?.on("line", (line: string) => {
        if (line.length > 256) return;
        try {
          const event = JSON.parse(line);
          if (event?.type === "cancel") signals.abort();
          if (event?.type === "browser.resume") browser.resume();
        } catch { /* Invalid local control frame. */ }
      });
      try {
        let objective = await inputText(positionals, !client && !consoleInput && !controlInput && command !== "resume");
        if (!objective && consoleInput && command !== "resume") objective = await consoleInput.question("SCode › ", { signal });
        objective = objective.trim();
        if ((!objective && !previous) || objective.length > 64000) throw new Error("Objetivo ausente o demasiado largo.");
        const model = createAdapter(profile, await profileSecret(profile));
        if (!plan && profile.capabilities?.tools?.fingerprint === profileFingerprint(profile)
          && profile.capabilities.tools.status === "unsupported") throw new Error("El modelo seleccionado no admite herramientas.");
        const session = previous ?? journal.create(workspace.id, objective.slice(0, 100));
        const observe = (event: EngineEvent) => {
          if (client) client.event(event);
          else if (format === "ndjson") console.log(JSON.stringify(event));
          else if (format === "text" && ["tool.finished", "task.started", "task.finished"].includes(event.type)) {
            process.stderr.write("\n" + event.type + " " + (event.correlationId ?? event.turnId) + "\n");
          }
        };
        let parentTurn: string | undefined;
        const touched = new Set(values.attach ?? []);
        const localTools = plan ? [] : [...workspaceTools(), ...gitTools(), ...terminal.tools, ...skillTools(library, () => [...touched]), ...webResearchTools(), ...browser.tools];
        let hooks: HookRunner | undefined;
        if (!plan && values.extensions) {
          const file = lstatSync(values.extensions);
          if (!file.isFile() || file.size > 128000) throw new Error("Configuración de extensiones inválida.");
          const configured = JSON.parse(readFileSync(values.extensions, "utf8")) as { mcp?: McpConfig[]; hooks?: HookConfig[] };
          if (!configured || typeof configured !== "object" || (configured.mcp && !Array.isArray(configured.mcp))
            || (configured.hooks && !Array.isArray(configured.hooks)) || (configured.mcp?.length ?? 0) > 12) throw new Error("Configuración de extensiones inválida.");
          hooks = new HookRunner(configured.hooks ?? [], { approved: true, root: workspace.root });
          for (const server of configured.mcp ?? []) {
            const connection = await connectMcp(server, { authorized: true, root: workspace.root, signal });
            servers.push(connection);
            localTools.push(...await connection.tools());
          }
        }
        if (!plan && (consoleInput || client?.ask)) localTools.push({
          name: "ask_user", description: "Ask the interactive user to clarify the task.", effect: "delegate",
          schema: { type: "object", required: ["question"], additionalProperties: false, properties: { question: { type: "string", maxLength: 2000 } } },
          async run(input, { signal }) { return { ok: true, output: client?.ask
            ? await client.ask(String(input.question), signal) : await consoleInput!.question(String(input.question) + "\n", { signal }) }; },
        });
        const agentProfiles = [...new Set(values["agent-profile"] ?? [])];
        const scopedTools = client?.tools ? localTools.filter((tool) => client.tools!.includes(tool.name)) : localTools;
        if (mode === "orchestrator" && !client?.selectAgent && !agentProfiles.length) throw new Error("Selecciona los modelos de subagentes en la TUI o con --agent-profile.");
        const available = [...scopedTools, ...(mode === "orchestrator" || (!plan && agentProfiles.length) ? [
          delegationTool(async (task, taskSignal) => {
            taskNotification(observe, journal, parentTurn, "task.proposed", { taskId: task.id, role: task.role, objective: task.objective });
            const selected = client?.selectAgent ? await client.selectAgent(task, taskSignal) : selectProfile(directory, task.profile);
            if (!selected) throw new Error("El subagente necesita un modelo asignado.");
            taskNotification(observe, journal, parentTurn, "task.assigned", { taskId: task.id, role: task.role,
              profileId: selected.id, model: selected.model, fingerprint: profileFingerprint(selected) });
            return selected;
          }, async (assignment, workerProfile, signal) => {
            const activated = assignment.skill ? library.activate(assignment.skill, "", {
              automatic: !(values.skill ?? []).includes(assignment.skill), files: [...touched],
            }) : undefined;
            if (activated?.skill.model && ![workerProfile.id, workerProfile.model].includes(activated.skill.model)) {
              throw new Error("La skill requiere otro perfil de subagente.");
            }
            const child = journal.create(workspace.id, assignment.objective.slice(0, 100), session.id);
            taskNotification(observe, journal, parentTurn, "task.started", { taskId: assignment.id, sessionId: child.id, profileId: workerProfile.id });
            const scoped = scopedTools.filter((tool) => assignment.mode === "read" ? tool.effect === "read" : tool.effect !== "delegate");
            const outcome = await runTurn(journal, {
              sessionId: child.id, profileId: workerProfile.id + "|" + profileFingerprint(workerProfile), root: workspace.root, signal,
              goal: { objective: assignment.objective, criteria: [] }, tools: scoped,
              adapter: createAdapter(workerProfile, await profileSecret(workerProfile)),
              context: ["Rol: " + assignment.role, instructions(workspace.root), activated?.content.slice(0, 16000) ?? ""].join("\n\n"), onEvent: observe,
            });
            taskNotification(observe, journal, parentTurn, "task.finished", { taskId: assignment.id, sessionId: child.id, status: outcome.status });
            return { sessionId: child.id, ...outcome };
          }, client?.selectAgent ? undefined : agentProfiles),
        ] : [])];
        const skillContext = [
          ...library.route(objective || session.goal?.objective || "", [...touched]),
          ...(values.skill ?? []).map((id) => library.activate(id, "", { files: [...touched], sessionId: session.id })),
        ].map(({ skill, content }) => skill.context === "fork"
          ? "Skill " + skill.id + " requires delegate_tasks with the skill field. Required model: " + (skill.model ?? "any authorized agent profile")
          : skill.name + "\n" + content.slice(0, 16000)).join("\n\n");
        const media = client?.mediaProfile ?? (values["media-profile"] ? selectProfile(directory, values["media-profile"]) : undefined);
        const attachments = await prepareAttachments(workspace.root, values.attach ?? [], profile, media, !!values["send-attachments"], signal);
        const turn = (goal?: string, followup?: string): Promise<Outcome> => runTurn(journal, {
          sessionId: session.id, profileId: profileKey, root: workspace.root, adapter: model, tools: available,
          goal: goal ? { objective: goal, criteria: values.criterion ?? [] } : undefined, followup,
          mode, signal,
          maxContextChars: profile.contextTokens ? Math.max(1000, (profile.contextTokens - profile.maxOutputTokens) * 3) : undefined,
          context: [instructions(workspace.root), client?.instructions ?? "", skillContext, attachments.context].join("\n\n"), attachments: attachments.attachments,
          hook: hooks?.run.bind(hooks),
          onText: client?.text ?? (format === "text" ? (text) => { process.stdout.write(text); } : undefined),
          onEvent(event) {
            if (event.sessionId === session.id) parentTurn = event.turnId;
            if (event.type === "checkpoint.created" && typeof event.payload.path === "string") touched.add(event.payload.path);
            observe(event);
          },
        });
        const outcome = await turn(objective || undefined);
        if (!plan && values.learn && outcome.status === "achieved" && !signal.aborted) {
          try {
            const learned = await remember(directory, workspace.root, profile, session.id, outcome, signal);
            if (learned) emit("experience.learned", { id: learned.id, name: learned.name, status: learned.status });
          } catch (error) {
            emit("experience.rejected", { reason: error instanceof Error ? error.message : String(error) });
          }
        }
        if (format === "text") console.log("\n" + outcome.status + " · " + outcome.summary + "\nSesión: " + session.id);
        else if (format === "json") emit("goal.result", { sessionId: session.id, ...outcome });
        return signal.aborted ? 130 : outcome.status === "achieved" || (plan && outcome.status === "unverified") ? 0 : 3;
      } finally {
        consoleInput?.close();
        controlInput?.close();
        if (controlInput) process.stdin.pause();
        client?.browserControl?.(undefined);
        await Promise.all([browser.close(), terminal.close(), ...servers.map((server) => server.close())]);
      }
    } finally { state.close(); }
  } finally {
    process.removeListener("SIGINT", onInterrupt);
    process.removeListener("SIGTERM", onInterrupt);
  }
}

function cursor(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw new Error("Cursor inválido.");
  return number;
}
