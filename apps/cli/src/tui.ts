import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { emitKeypressEvents, type Key } from "node:readline";
import { stripVTControlCharacters } from "node:util";
import { dataDirectory } from "@scode/platform/data-dir";
import { runPiped } from "@scode/platform/process";
import { openState } from "@scode/storage";
import { Journal } from "../../../packages/core/src/journal.ts";
import type { AgentProposal } from "../../../packages/core/src/delegation.ts";
import { SkillLibrary } from "../../../packages/extensions/src/index.ts";
import { profileFingerprint, type ProviderProfile, universalDetector } from "../../../packages/providers/src/index.ts";
import { decodeText, hashBytes, readWorkspaceFile, replaceFile, workspacePath } from "../../../packages/tools/src/filesystem.ts";
import { runCommand } from "./developer.ts";
import { chooseConnectionModel, createLocalProfile, editConnection, removeConnection, globalProfiles } from "./profiles.ts";
import type { ConnectionPrompt } from "./connect.ts";

type Mode = "build" | "plan" | "orchestrator";
interface Agent { label: string; mode: Mode; profile?: string; model?: string; instructions?: string; tools?: string[] }
interface Item<T> { label: string; value: T }
interface Choice { kind: "choice"; title: string; items: readonly Item<unknown>[]; filter: string; selected: number; settle(value?: unknown): void }
interface Input { kind: "input"; title: string; content: string; caret: number; hidden?: boolean; multiline?: boolean; settle(value?: string): void }
interface View { kind: "view"; title: string; lines: string[]; offset: number }
type Modal = Choice | Input | View;
type Prompt = { text: string; agent: Agent; model: ProviderProfile; media?: ProviderProfile; attachments: string[]; skills: string[]; learn: boolean };
const baseAgents: Agent[] = [{ label: "Build", mode: "build" }, { label: "Plan", mode: "plan" }, { label: "Orquestador", mode: "orchestrator" }];
const ascii = [
  "#####   #####   #####   ####    #####",
  "#       #       #   #   #   #   #    ",
  "#####   #       #   #   #   #   #### ",
  "    #   #       #   #   #   #   #    ",
  "#####   #####   #####   ####    #####",
];
const color = { bg: "\x1b[48;5;234m", panel: "\x1b[48;5;236m", fg: "\x1b[38;5;254m", dim: "\x1b[38;5;248m", accent: "\x1b[38;5;117m", bright: "\x1b[38;5;231m" };

export function terminalText(value: string): string {
  return stripVTControlCharacters(value).replace(/[\x00-\x08\x0B-\x1F\x7F-\x9F]/g, "");
}
export function searchItems<T>(items: readonly Item<T>[], query: string): Item<T>[] {
  const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return items.filter(({ label }) => words.every((word) => normalize(label).includes(word)));
}

function wrap(value: string, width: number): string[] {
  return terminalText(value).replace(/\t/g, "  ").split("\n").flatMap((line) => {
    const rows: string[] = [];
    let row = "";
    let used = 0;
    for (const char of line) {
      const size = Bun.stringWidth(char);
      if (used + size > width && row) { rows.push(row); row = ""; used = 0; }
      row += char;
      used += size;
    }
    rows.push(row);
    return rows;
  });
}

function edit(
  value: string, index: number, raw: string | undefined, key: Key, multiline: boolean,
): [string, number] {
  const before = value.slice(0, index);
  const after = value.slice(index);
  const left = [...before].at(-1)?.length ?? 0;
  const right = [...after][0]?.length ?? 0;
  if (key.name === "left") return [value, index - left];
  if (key.name === "right") return [value, index + right];
  if (key.name === "home" || (key.ctrl && key.name === "a")) return [value, before.lastIndexOf("\n") + 1];
  if (key.name === "end" || (key.ctrl && key.name === "e")) return [value, after.includes("\n") ? index + after.indexOf("\n") : value.length];
  if (key.name === "backspace") return [before.slice(0, index - left) + after, index - left];
  if (key.name === "delete") return [before + after.slice(right), index];
  let input = !key.ctrl && !key.meta && raw ? terminalText(raw) : "";
  if (multiline && ((key.name === "return" && (key.shift || key.meta)) || (key.ctrl && key.name === "j"))) input = "\n";
  if (!multiline) input = input.replace(/\n/g, "");
  return input ? [before + input + after, index + input.length] : [value, index];
}

export async function openTui(): Promise<number> {
  const input = process.stdin;
  const output = process.stdout;
  if (!input.isTTY || !output.isTTY) {
    process.stderr.write("SCode requiere una terminal para la TUI. Usa scode --help para las opciones headless.\n");
    return 2;
  }
  const directory = dataDirectory();
  const agentFile = join(directory, "agents.json");
  const settingsFile = join(directory, "extensions.json");
  const lifetime = new AbortController();
  let root = process.cwd();
  let session: string | undefined;
  let connection: ProviderProfile | undefined;
  let media: ProviderProfile | undefined;
  let learn = false;
  let activeIndex = 0;
  let modal: Modal | undefined;
  let composer = "";
  let caret = 0;
  let scroll = 0;
  let status = "";
  let usage = { input: 0, output: 0 };
  let running: AbortController | undefined;
  let queued: Prompt[] = [];
  let attachments: string[] = [];
  let selectedSkills: string[] = [];
  let browserResume: (() => void) | undefined;
  const transcript: { label: string; text: string }[] = [];
  const assignments = new Map<string, ProviderProfile>();
  let rendering: ReturnType<typeof setTimeout> | undefined;
  let exit!: () => void;
  const done = new Promise<void>((resolveDone) => { exit = resolveDone; });
  let job: Promise<void> | undefined;
  let cachedGlobalProfiles: ProviderProfile[] = []; // Caché para conexiones globales

  const saved = readAgentFile();
  const agents = [...baseAgents, ...saved];
  const active = () => agents[activeIndex]!;
  const message = (label: string, text: string) => { transcript.push({ label, text }); scroll = 0; invalidate(); };
  const setStatus = (text: string) => { status = text; invalidate(); };
  const show = (title: string, text: string) => { modal = { kind: "view", title, lines: text.split("\n"), offset: 0 }; invalidate(); };

  // Función para actualizar el caché de conexiones globales
  async function updateGlobalProfilesCache() {
    try {
      cachedGlobalProfiles = await globalProfiles();
    } catch (error) {
      console.warn("Error al actualizar caché de conexiones globales:", error);
      // Mantener el caché anterior en caso de error
    }
  }

  function readAgentFile(): Agent[] {
    if (!lstatSync(agentFile, { throwIfNoEntry: false })?.isFile()) return [];
    const stored: unknown = JSON.parse(readFileSync(agentFile, "utf8"));
    if (!Array.isArray(stored)) throw new Error("Los perfiles de agente son inválidos.");
    return stored.filter((item): item is Agent => !!item && typeof item.label === "string"
      && ["build", "plan", "orchestrator"].includes(item.mode)
      && [item.profile, item.model, item.instructions].every((value) => value === undefined || typeof value === "string")
      && (item.tools === undefined || (Array.isArray(item.tools) && item.tools.every((name: unknown) => typeof name === "string"))));
  }

  function save(path: string, value: unknown): void {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temp = join(directory, ".scode-" + crypto.randomUUID());
    try {
      writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      renameSync(temp, path);
    } finally { rmSync(temp, { force: true }); }
  }

  function invalidate() {
    if (rendering || lifetime.signal.aborted) return;
    rendering = setTimeout(() => { rendering = undefined; draw(); }, 16);
  }

  // Actualizar el caché de conexiones globales periódicamente
  async function refreshGlobalProfiles() {
    await updateGlobalProfilesCache();
    // Programar la próxima actualización en 30 segundos
    if (!lifetime.signal.aborted) {
      setTimeout(() => {
        void refreshGlobalProfiles();
      }, 30000);
    }
  }

  // Iniciar la actualización periódica
  void refreshGlobalProfiles();

  function draw() {
    const columns = Math.max(20, output.columns ?? 80);
    const rows = Math.max(12, output.rows ?? 24);
    const width = Math.min(columns - 4, 104);
    const margin = " ".repeat(Math.max(1, Math.floor((columns - width) / 2)));
    const lines: { str: string; fg?: string; bg?: string; caret?: number }[] = [];
    const add = (str = "", fg = color.fg, bg = color.bg, pos?: number) => lines.push({ str, fg, bg, caret: pos });
    
    // Mostrar información de la conexión con etiquetas claras
    let connectionInfo = "Sin modelo";
    if (connection) {
      const isGlobal = cachedGlobalProfiles.some(gp => gp.id === connection!.id);
      const autoDetected = connection.autoDetection ? ` (${connection.autoDetection.confidence})` : "";
      const globalLabel = isGlobal ? " [global]" : "";
      connectionInfo = connection.id + globalLabel + autoDetected + " / " + connection.model;
    }
    
    const name = active().label + "  ·  " + connectionInfo;
    const fit = (str: string) => wrap(str, width)[0] ?? "";
    add(fit("SCode   " + root), color.dim);
    add(fit(name), color.accent);
    add();
    const available = rows - 10;
    if (modal) {
      add(fit(modal.title), color.bright, color.panel);
      if (modal.kind === "choice") {
        const selected = modal.selected;
        add(fit("Buscar  " + modal.filter), color.accent, color.panel, Bun.stringWidth("Buscar  " + modal.filter));
        const matches = searchItems(modal.items, modal.filter);
        const offset = Math.max(0, modal.selected - available + 1);
        if (!matches.length) add("Sin resultados", color.dim);
        matches.slice(offset, offset + available).forEach(({ label }, index) => {
          const current = index + offset === selected;
          add(fit((current ? "› " : "  ") + label), current ? color.accent : color.fg, current ? color.panel : color.bg);
        });
        add("↑ ↓ navegar  ·  Enter seleccionar  ·  Esc volver", color.dim);
      } else if (modal.kind === "input") {
        const content = modal.hidden ? "•".repeat([...modal.content].length) : modal.content;
        const pos = modal.hidden ? [...modal.content.slice(0, modal.caret)].length : modal.caret;
        const all = wrap(content, width);
        const prefix = wrap(content.slice(0, pos), width);
        const row = Math.min(all.length - 1, prefix.length - 1);
        const offset = Math.max(0, row - available + 1);
        all.slice(offset, offset + available).forEach((str, index) => add(str, color.bright, color.panel,
          index + offset === row ? Math.min(width - 1, Bun.stringWidth(prefix.at(-1) ?? "")) : undefined));
        add(modal.multiline ? "Ctrl+S guardar  ·  Enter nueva línea  ·  Esc volver" : "Enter aceptar  ·  Esc volver", color.dim);
      } else {
        const document = modal.lines.flatMap((line) => wrap(line, width));
        const offset = Math.min(modal.offset, Math.max(0, document.length - available));
        document.slice(offset, offset + available).forEach((str) => add(str));
        add("↑ ↓ / PgUp PgDn desplazar  ·  Esc volver", color.dim);
      }
    } else {
      const promptLines = wrap(composer, width - 2);
      const promptPrefix = wrap(composer.slice(0, caret), width - 2);
      const promptOffset = Math.max(0, promptPrefix.length - 4);
      const bodyRoom = Math.max(1, rows - Math.min(promptLines.length, 4) - 8);
      if (!transcript.length && width >= 38 && bodyRoom >= ascii.length) {
        for (let i = 0; i < Math.floor((bodyRoom - ascii.length) / 2); i++) add();
        for (const line of ascii) add(" ".repeat(Math.floor((width - line.length) / 2)) + line, color.accent);
        for (let i = lines.length - 3; i < bodyRoom; i++) add();
      } else {
        const details = transcript.slice(-200).flatMap(({ label, text }) => wrap(label + "  " + text, width));
        const end = Math.max(0, details.length - scroll);
        for (const line of details.slice(Math.max(0, end - bodyRoom), end)) add(line);
      }
      add();
      promptLines.slice(promptOffset, promptOffset + 4).forEach((line, index) => {
        const current = index + promptOffset === promptPrefix.length - 1;
        add((index + promptOffset === 0 ? "› " : "  ") + line, color.bright, color.panel,
          current ? Math.min(width - 1, 2 + Bun.stringWidth(promptPrefix.at(-1) ?? "")) : undefined);
      });
      add(fit((running ? "Ejecutando  ·  Esc cancelar" : "Enter enviar") + (queued.length ? "  ·  " + queued.length + " en cola" : "")
        + (attachments.length ? "  ·  " + attachments.length + " adjuntos" : "")), color.dim);
      add(fit("Shift+Tab agente  ·  Ctrl+P comandos  ·  Ctrl+C salir"), color.dim);
    }
    if (status) add(fit(status), color.accent);
    let cursor = "";
    let screen = "\x1b[?25l\x1b[H";
    for (const [index, line] of lines.slice(0, rows).entries()) {
      const str = fit(line.str);
      const length = Bun.stringWidth(str);
      screen += color.bg + margin + (line.bg ?? color.bg) + (line.fg ?? color.fg) + str
        + " ".repeat(Math.max(0, width - length)) + color.bg + "\x1b[K";
      if (index + 1 < rows) screen += "\r\n";
      if (line.caret !== undefined) cursor = "\x1b[" + (index + 1) + ";" + (margin.length + line.caret + 1) + "H";
    }
    output.write(screen + "\x1b[J" + (cursor ? cursor + "\x1b[?25h" : ""));
  }

  function choose<T>(title: string, items: readonly Item<T>[], signal = lifetime.signal): Promise<T> {
    if (signal.aborted) return Promise.reject(signal.reason);
    if (modal && modal.kind !== "view") modal.settle();
    return new Promise((resolveChoice, reject) => {
      const box: Choice = { kind: "choice", title, items, filter: "", selected: 0, settle(value) {
        signal.removeEventListener("abort", abort);
        if (modal === box) modal = undefined;
        invalidate();
        if (value === undefined) reject(new DOMException("Selección cancelada.", "AbortError"));
        else resolveChoice(value as T);
      } };
      const abort = () => box.settle();
      signal.addEventListener("abort", abort, { once: true });
      modal = box;
      invalidate();
    });
  }

  function ask(title: string, options: { hidden?: boolean; initial?: string; multiline?: boolean } = {}, signal = lifetime.signal): Promise<string> {
    if (signal.aborted) return Promise.reject(signal.reason);
    if (modal && modal.kind !== "view") modal.settle();
    return new Promise((resolveInput, reject) => {
      const content = options.initial ?? "";
      const box: Input = { kind: "input", title, content, caret: content.length, ...options, settle(value) {
        signal.removeEventListener("abort", abort);
        if (modal === box) modal = undefined;
        invalidate();
        if (value === undefined) reject(new DOMException("Entrada cancelada.", "AbortError"));
        else resolveInput(value);
      } };
      const abort = () => box.settle();
      signal.addEventListener("abort", abort, { once: true });
      modal = box;
      invalidate();
    });
  }

  function prompt(signal = lifetime.signal): ConnectionPrompt {
    return { ask: (title, options) => ask(title, options, signal), choose: (title, items) => choose(title, items, signal) };
  }

  async function pickModel(title: string, requireTools = false, signal = lifetime.signal) {
    const available = profiles(directory);
    if (!available.length) throw new Error("Añade una conexión compatible con /connect.");
    
    // Separar conexiones globales y locales para mostrarlas con etiquetas claras
    const globalConnections = await globalProfiles();
    const localConnections = available.filter(p => !globalConnections.some(gp => gp.id === p.id));
    
    // Crear opciones con etiquetas claras
    const options = [
      ...globalConnections.map(profile => ({ 
        label: profile.id + " [global] · " + profile.protocol + " · " + profile.model, 
        value: profile.id 
      })),
      ...localConnections.map(profile => ({ 
        label: profile.id + " [local] · " + profile.protocol + " · " + profile.model, 
        value: profile.id 
      }))
    ];
    
    const id = await choose(title, options, signal);
    const selected = await chooseConnectionModel(directory, id, prompt(signal), signal);
    if (requireTools && selected.capabilities?.tools?.status === "unsupported"
      && selected.capabilities.tools.fingerprint === profileFingerprint(selected)) throw new Error("El modelo seleccionado no admite herramientas.");
    return selected;
  }

  async function selectAgent(task: AgentProposal, signal: AbortSignal, parentSession: string) {
    const key = parentSession + "\n" + task.id + "\n" + task.role;
    const prior = assignments.get(key);
    if (prior && profiles(directory).some((profile) => profile.id === prior.id &&
      profileFingerprint({ ...profile, model: prior.model }) === profileFingerprint(prior))) return prior;
    const selected = await pickModel("Modelo para " + task.role + " · " + task.objective, true, signal);
    assignments.set(key, selected);
    message("Subagente", task.role + " · " + selected.id + " / " + selected.model);
    return selected;
  }

  function openWorkspace(path: string) {
    const state = openState(directory);
    try { root = state.register(resolve(root, path)).root; }
    finally { state.close(); }
    session = undefined;
    transcript.length = 0;
    attachments = [];
    selectedSkills = [];
    setStatus("Workspace activo");
  }

  async function command(...args: string[]) {
    let result: unknown;
    await runCommand([args[0]!, "--workspace", root, "--data-dir", directory, "--format", "json", "--", ...args.slice(1)], {
      signal: lifetime.signal, emit(_type, data) { result = data; }, event() {},
    });
    return result;
  }

  function requireSession() {
    if (!session) throw new Error("Abre o inicia una sesión.");
    return session;
  }

  const library = () => new SkillLibrary({ root, dataDir: directory });
  const discover = async () => {
    const allProfiles = profiles(directory);
    const globalConnections = await globalProfiles();
    return allProfiles.map((profile) => {
      const isGlobal = globalConnections.some(gp => gp.id === profile.id);
      const typeLabel = isGlobal ? "[global]" : "[local]";
      return { label: profile.id + " " + typeLabel + " · " + profile.protocol, value: profile.id };
    });
  };
  function switchAgent(index: number) {
    activeIndex = index;
    const agent = active();
    if (agent.profile) {
      const existing = profiles(directory).find(({ id }) => id === agent.profile);
      connection = existing && { ...existing, model: agent.model ?? existing.model };
    }
    invalidate();
  }

  async function configureAgent() {
    const id = await choose("Perfiles de agente", [{ label: "Nuevo perfil", value: -1 },
      ...agents.slice(baseAgents.length).map(({ label }, index) => ({ label, value: index + baseAgents.length }))]);
    const current = id < 0 ? undefined : agents[id];
    const label = (await ask("Nombre del perfil", { initial: current?.label })).trim();
    if (!label || agents.some((agent, index) => index !== id && agent.label.toLowerCase() === label.toLowerCase())) {
      throw new Error("Elige un nombre de perfil único.");
    }
    const mode = await choose("Comportamiento del perfil", baseAgents.map((agent) => ({ label: agent.label, value: agent.mode })));
    const selected = await pickModel("Modelo del perfil", mode !== "plan");
    
    // Mostrar información adicional sobre la conexión seleccionada
    if (selected.autoDetection) {
      setStatus(`Conexión autodetectada: ${selected.id} (${selected.autoDetection.confidence} confianza)`);
    }
    
    const instructions = await ask("Instrucciones del perfil", { initial: current?.instructions, multiline: true });
    const allowed = mode === "plan" ? "" : await ask("Herramientas (nombres separados por comas; vacío para todas)", { initial: current?.tools?.join(", ") });
    const next: Agent = { label, mode, profile: selected.id, model: selected.model, instructions,
      ...(allowed.trim() ? { tools: allowed.split(",").map((name) => name.trim()).filter(Boolean) } : {}) };
    const index = id < 0 ? agents.length : id;
    agents[index] = next;
    save(agentFile, agents.slice(baseAgents.length));
    switchAgent(index);
  }

  const commands = [
    { id: "connect", label: "Conectar proveedor", run: async () => { connection = await createLocalProfile(directory, prompt(), lifetime.signal); setStatus("Conexión guardada"); } },
    { id: "connections", label: "Gestionar conexiones", run: async () => {
      const operation = await choose("Conexiones globales", [
        { label: "Añadir conexión global", value: "add-global" }, 
        { label: "Editar conexión global", value: "edit-global" }, 
        { label: "Retirar conexión global", value: "remove-global" },
        { label: "Añadir conexión local", value: "add-local" },
        { label: "Editar conexión local", value: "edit-local" },
        { label: "Retirar conexión local", value: "remove-local" },
        { label: "Ver conexiones globales", value: "list-global" },
        { label: "Ver todas las conexiones", value: "list-all" }
      ]);
      
      if (operation === "add-global" || operation === "add-local") {
        const isGlobal = operation === "add-global";
        connection = await createLocalProfile(directory, prompt(), lifetime.signal, undefined, isGlobal);
        setStatus(isGlobal ? "Conexión global añadida" : "Conexión local añadida");
      } else if (operation === "edit-global" || operation === "edit-local") {
        const isGlobal = operation === "edit-global";
        const connections = isGlobal ? await globalProfiles() : profiles(directory).filter(p => !globalProfiles().some(gp => gp.id === p.id));
        if (connections.length === 0) {
          setStatus(isGlobal ? "No hay conexiones globales" : "No hay conexiones locales");
          return;
        }
        const id = await choose("Seleccionar conexión", connections.map(conn => ({ label: conn.id + " · " + conn.protocol, value: conn.id })));
        connection = await editConnection(directory, id, prompt(), lifetime.signal, isGlobal);
        setStatus(isGlobal ? "Conexión global editada" : "Conexión local editada");
      } else if (operation === "remove-global" || operation === "remove-local") {
        const isGlobal = operation === "remove-global";
        const connections = isGlobal ? await globalProfiles() : profiles(directory).filter(p => !globalProfiles().some(gp => gp.id === p.id));
        if (connections.length === 0) {
          setStatus(isGlobal ? "No hay conexiones globales" : "No hay conexiones locales");
          return;
        }
        const id = await choose("Seleccionar conexión", connections.map(conn => ({ label: conn.id + " · " + conn.protocol, value: conn.id })));
        await removeConnection(directory, id, isGlobal);
        if (connection?.id === id) connection = undefined;
        setStatus(isGlobal ? "Conexión global retirada" : "Conexión local retirada");
      } else if (operation === "list-global") {
        const connections = await globalProfiles();
        if (connections.length === 0) {
          setStatus("No hay conexiones globales");
          return;
        }
        show("Conexiones globales", connections.map(conn => 
          `${conn.id} · ${conn.protocol}\n${conn.endpoint}\nModelo: ${conn.model}${conn.autoDetection ? " (autodetectada)" : ""}`
        ).join("\n\n"));
      } else if (operation === "list-all") {
        const allConnections = profiles(directory);
        const globalConnections = await globalProfiles();
        
        if (allConnections.length === 0) {
          setStatus("No hay conexiones configuradas");
          return;
        }
        
        show("Todas las conexiones", allConnections.map(conn => {
          const isGlobal = globalConnections.some(gp => gp.id === conn.id);
          const typeLabel = isGlobal ? "[global]" : "[local]";
          const autoDetectedLabel = conn.autoDetection ? " (autodetectada)" : "";
          return `${conn.id} ${typeLabel}${autoDetectedLabel} · ${conn.protocol}\n${conn.endpoint}\nModelo: ${conn.model}`;
        }).join("\n\n"));
      }
    } },
    { id: "connection-details", label: "Ver detalles de la conexión actual", run: async () => {
      if (!connection) {
        setStatus("No hay conexión seleccionada");
        return;
      }
      
      const isGlobal = profiles().some(gp => gp.id === connection!.id);
      const globalLabel = isGlobal ? "[global]" : "[local]";
      const autoDetectedLabel = connection.autoDetection ? " (autodetectada)" : "";
      
      const details = [
        `ID: ${connection.id} ${globalLabel}${autoDetectedLabel}`,
        `Proveedor: ${connection.protocol}`,
        `Endpoint: ${connection.endpoint}`,
        `Modelo: ${connection.model}`,
        `Máximo tokens de salida: ${connection.maxOutputTokens}`,
        connection.contextTokens ? `Tokens de contexto: ${connection.contextTokens}` : null,
        connection.credential ? `Variable de credencial: ${connection.credential}` : null,
        connection.authentication ? `Tipo de autenticación: ${connection.authentication.type}` : null,
        connection.autoDetection ? `Detección: ${connection.autoDetection.source} (${connection.autoDetection.confidence} confianza)` : null,
        connection.autoDetection ? `Detectada en: ${new Date(connection.autoDetection.detectedAt).toLocaleString()}` : null,
      ].filter(Boolean).join("\n");
      
      show("Detalles de la conexión", details);
    } },
    { id: "model", label: "Elegir proveedor y modelo", run: async () => { connection = await pickModel("Modelo del objetivo", active().mode !== "plan"); } },
    { id: "detect-connections", label: "Detectar conexiones automáticamente", run: async () => {
      try {
        setStatus("Detectando conexiones disponibles...");
        const detectedProfiles = await universalDetector.detectAndConvert();
        
        if (detectedProfiles.length === 0) {
          setStatus("No se detectaron conexiones automáticamente");
          return;
        }
        
        // Mostrar conexiones detectadas y permitir seleccionar cuáles importar
        const choices = detectedProfiles.map((profile, index) => ({
          label: `${profile.id} · ${profile.protocol} (${profile.autoDetection?.confidence || 'desconocida'} confianza)`,
          value: index.toString()
        }));
        
        choices.push({ label: "Importar todas", value: "all" });
        
        const selection = await choose("Conexiones detectadas", choices);
        
        if (selection === "all") {
          // Importar todas las conexiones detectadas como conexiones globales
          let importedCount = 0;
          for (const profile of detectedProfiles) {
            try {
              // Verificar si ya existe
              const entries = await globalProfiles();
              if (!entries.some((entry) => entry.id === profile.id)) {
                // En una implementación real, aquí llamaríamos a una función para guardar
                // Por ahora solo incrementamos el contador
                importedCount++;
              }
            } catch (error) {
              console.warn(`No se pudo importar la conexión ${profile.id}:`, error);
            }
          }
          setStatus(`Preparadas ${importedCount} conexiones para importar`);
        } else {
          // Importar una conexión específica
          const index = parseInt(selection);
          const profile = detectedProfiles[index];
          if (profile) {
            try {
              // Verificar si ya existe
              const entries = await globalProfiles();
              if (!entries.some((entry) => entry.id === profile.id)) {
                // En una implementación real, aquí llamaríamos a una función para guardar
                setStatus(`Conexión preparada para importar: ${profile.id}`);
              } else {
                setStatus(`La conexión ${profile.id} ya existe`);
              }
            } catch (error) {
              setStatus(`Error al preparar conexión: ${error instanceof Error ? error.message : 'Error desconocido'}`);
            }
          }
        }
        
        show("Conexiones detectadas", detectedProfiles.map(profile => 
          `${profile.id} · ${profile.protocol}\n${profile.endpoint}\nModelo: ${profile.model}${profile.autoDetection ? ` (${profile.autoDetection.confidence} confianza)` : ""}`
        ).join("\n\n"));
      } catch (error) {
        setStatus(`Error en detección: ${error instanceof Error ? error.message : 'Error desconocido'}`);
      }
    } },
    { id: "agent", label: "Cambiar agente", run: async () => switchAgent(await choose("Agente activo", agents.map(({ label, mode }, index) => ({ label: label + " · " + mode, value: index })))) },
    { id: "profiles", label: "Crear o editar perfil de agente", run: configureAgent },
    { id: "new", label: "Nueva sesión", run: () => {
      if (running || queued.length) throw new Error("Finaliza o cancela los objetivos de la sesión activa.");
      session = undefined; transcript.length = 0; usage = { input: 0, output: 0 }; setStatus("Nueva sesión");
    } },
    { id: "sessions", label: "Abrir sesión", run: async () => {
      if (running || queued.length) throw new Error("Hay objetivos en ejecución o en cola.");
      const sessions = await command("session", "list") as { id: string; title: string }[];
      const id = await choose("Sesiones del workspace", sessions.map((item) => ({ label: item.title + " · " + item.id.slice(0, 8), value: item.id })));
      const current = await command("session", "export", id) as {
        session: { profile_id: string | null };
        messages: { value: { role: string; text?: string } }[];
        events: { type: string; payload: Record<string, unknown> }[];
      };
      session = id; transcript.length = 0; usage = { input: 0, output: 0 };
      const lastProfile = profiles(directory).find(({ id: key }) => current.session.profile_id?.startsWith(key + "|"));
      if (lastProfile && current.session.profile_id) {
        const fingerprint = current.session.profile_id.slice(lastProfile.id.length + 1);
        try {
          const data: unknown = JSON.parse(fingerprint);
          if (Array.isArray(data) && typeof data[3] === "string") {
            const lastModel = { ...lastProfile, model: data[3] };
            if (profileFingerprint(lastModel) === fingerprint) connection = lastModel;
          }
        } catch { /* Historical sessions may store an ID without a fingerprint. */ }
      }
      for (const { value } of current.messages) if (value.text) message(value.role === "user" ? "Tú" : "SCode", value.text);
      for (const event of current.events) {
        if (event.type === "model.usage") { usage.input += Number(event.payload.input) || 0; usage.output += Number(event.payload.output) || 0; }
        if (event.type === "task.assigned") {
          const { taskId, role, profileId, model, fingerprint } = event.payload;
          const existing = profiles(directory).find(({ id }) => id === profileId);
          if (existing && typeof model === "string" && profileFingerprint({ ...existing, model }) === fingerprint) {
            assignments.set(id + "\n" + taskId + "\n" + role, { ...existing, model });
          }
        }
      }
      setStatus("Sesión " + id.slice(0, 8));
    } },
    { id: "workspace", label: "Abrir workspace", run: async () => {
      if (running || queued.length) throw new Error("Hay objetivos en ejecución o en cola.");
      openWorkspace(await ask("Ruta del workspace", { initial: root }));
    } },
    { id: "attach", label: "Adjuntar archivo al próximo objetivo", run: async () => {
      const path = await ask("Adjuntar al próximo envío · ruta dentro del workspace");
      if (!lstatSync(isAbsolute(path) ? path : join(root, path), { throwIfNoEntry: false })?.isFile()) throw new Error("Archivo no encontrado.");
      attachments.push(path); setStatus("Adjunto añadido");
    } },
    { id: "media", label: "Elegir modelo para analizar adjuntos", run: async () => {
      media = await pickModel("Modelo para los adjuntos");
      setStatus("Adjuntos · " + media.id + " / " + media.model);
    } },
    { id: "skills", label: "Elegir skill", run: async () => {
      const skill = await choose("Skills", library().catalog().filter(({ userInvocable }) => userInvocable)
        .map((item) => ({ label: item.name + " · " + item.description, value: item.id })));
      selectedSkills = [...new Set([...selectedSkills, skill])]; setStatus("Skill elegida: " + skill);
    } },
    { id: "plugins", label: "Skills e integraciones instaladas", run: () => show("Integraciones activas",
      library().catalog().map(({ name, scope, description }) => name + " · " + scope + "\n" + description).join("\n\n")) },
    { id: "skill-install", label: "Instalar skill local", run: async () => {
      const path = await ask("Directorio de la skill");
      const installed = library().install(resolve(root, path));
      setStatus("Skill instalada · " + installed.name);
    } },
    { id: "experience", label: "Experiencias y aprendizaje", run: async () => {
      const operation = await choose("Aprendizaje", [
        { label: learn ? "Desactivar aprendizaje para los próximos objetivos" : "Aprender de los próximos objetivos verificados", value: "toggle" },
        { label: "Ver experiencias", value: "list" }, { label: "Promover borrador a skill", value: "promote" },
      ]);
      if (operation === "toggle") { learn = !learn; setStatus("Aprendizaje " + (learn ? "activo" : "inactivo")); return; }
      const items = await command("experience", "list") as { id: string; title: string; status: string; procedure: string }[];
      const item = await choose("Experiencias", items.filter(({ status }) => operation !== "promote" || status === "draft")
        .map((item) => ({ label: item.title + " · " + item.status, value: item })));
      if (operation === "promote") { await command("experience", "promote", item.id); setStatus("Experiencia promovida"); }
      else show(item.title, item.procedure);
    } },
    { id: "mcp", label: "Configurar servidores MCP y hooks", run: async () => {
      const initial = lstatSync(settingsFile, { throwIfNoEntry: false })?.isFile() ? readFileSync(settingsFile, "utf8") : '{\n  "mcp": [],\n  "hooks": []\n}';
      const content = JSON.parse(await ask("Configuración MCP / hooks", { initial, multiline: true }));
      if (!content || typeof content !== "object" || Array.isArray(content)
        || (content.mcp !== undefined && !Array.isArray(content.mcp)) || (content.hooks !== undefined && !Array.isArray(content.hooks))) {
        throw new Error("Introduce un objeto con listas mcp y hooks.");
      }
      if (active().mode === "plan") throw new Error("Plan no edita la configuración. Elige Build.");
      save(settingsFile, content); setStatus("MCP y hooks configurados");
    } },
    { id: "tools", label: "Ver herramientas", run: async () => {
      const tools = await command("tools", "list") as { name: string; description: string }[];
      show("Herramientas", tools.map(({ name, description }) => name + "\n" + description).join("\n\n"));
    } },
    { id: "context", label: "Ver uso y contexto de sesión", run: () => show("Uso y contexto", [
      "Workspace: " + root, "Sesión: " + (session ?? "nueva"), "Modelo: " + (connection?.model ?? "sin seleccionar"),
      "Tokens informados · entrada " + usage.input + " · salida " + usage.output,
      "Ventana del perfil: " + (connection?.contextTokens ?? "sin declarar"),
      "Mensajes visibles: " + transcript.length,
    ].join("\n")) },
    { id: "diff", label: "Ver diff de Git", run: async () => {
      if (active().mode === "plan") throw new Error("Plan solo conversa. Elige Build para consultar Git.");
      const result = await runPiped({ argv: ["git", "--no-optional-locks", "diff", "--no-ext-diff", "--no-color", "HEAD", "--"],
        cwd: root, timeoutMs: 30000, maxOutputBytes: 1024 * 1024, signal: lifetime.signal });
      if (result.exitCode !== 0 || result.stopReason) throw new Error(result.stderr || "Git no pudo mostrar el diff.");
      show("Diff de Git", result.stdout || "Sin diferencias.");
    } },
    { id: "edit", label: "Editar archivo del workspace", run: async () => {
      if (active().mode === "plan" || running) throw new Error("El editor requiere Build u Orquestador sin un objetivo activo.");
      const path = await ask("Ruta relativa del archivo");
      const target = workspacePath(root, path, true);
      const existing = lstatSync(target, { throwIfNoEntry: false }) ? readWorkspaceFile(root, path).bytes : undefined;
      const initial = existing ? decodeText(existing) : "";
      const content = await ask("Editar " + path, { initial, multiline: true });
      if (content !== initial) replaceFile(root, path, existing ? hashBytes(existing) : null, Buffer.from(content, "utf8"));
      setStatus("Editor · " + path);
    } },
    { id: "restore", label: "Restaurar archivos de un checkpoint", run: async () => {
      if (active().mode === "plan" || running) throw new Error("La restauración requiere un agente de ejecución inactivo.");
      const id = requireSession();
      const entries = await command("session", "checkpoints", id) as { sequence: number; path: string }[];
      const from = await choose("Restaurar cambios posteriores a", [{ label: "Inicio de la sesión", value: "0" },
        ...entries.map(({ sequence, path }) => ({ label: sequence + " · " + path, value: String(sequence) }))]);
      show("Restauración", JSON.stringify(await command("session", "restore", id, "files", from), null, 2));
    } },
    { id: "browser", label: "Devolver al agente el control del navegador", run: () => {
      if (!browserResume) throw new Error("No hay navegador asociado al turno activo.");
      browserResume(); setStatus("Control devuelto al agente");
    } },
    { id: "queue", label: "Ver o retirar objetivos en cola", run: async () => {
      const index = await choose("Retirar objetivo de la cola", queued.map((item, index) => ({ label: item.text, value: index })));
      queued.splice(index, 1); setStatus("Objetivo retirado");
    } },
    { id: "settings", label: "Ajustes", run: async () => {
      const next = await choose("Ajustes globales", [
        { label: "Conexiones", value: "connections" }, { label: "Perfiles de agente", value: "profiles" }, { label: "MCP y hooks", value: "mcp" },
      ]);
      await commands.find(({ id }) => id === next)?.run();
    } },
    { id: "exit", label: "Salir de SCode", run: () => close() },
  ];

  async function palette() {
    const id = await choose("Comandos", commands.map((item) => ({ label: "/" + item.id + "  ·  " + item.label, value: item.id })));
    await commands.find((item) => item.id === id)?.run();
  }

  async function submit() {
    const text = composer.trim();
    if (!text) return;
    if (text.startsWith("/")) {
      const selected = commands.find(({ id }) => "/" + id === text);
      if (selected) { composer = ""; caret = 0; await selected.run(); return; }
    }
    if (!connection) connection = await pickModel("Elige el modelo para tu objetivo", active().mode !== "plan");
    queued.push({ text, agent: active(), model: connection, media, attachments: [...attachments], skills: [...selectedSkills], learn });
    composer = ""; caret = 0; attachments = []; selectedSkills = []; invalidate();
    startQueue();
  }

  function startQueue() {
    if (job || !queued.length || lifetime.signal.aborted) return;
    job = drain().finally(() => { job = undefined; startQueue(); });
  }

  async function drain() {
    while (queued.length && !lifetime.signal.aborted) {
      const item = queued.shift()!;
      const interruption = new AbortController();
      running = interruption;
      const signal = AbortSignal.any([lifetime.signal, interruption.signal]);
      message("Tú", item.text);
      const options = ["--data-dir", directory, "--workspace", root, "--format", "ndjson", "--mode", item.agent.mode,
        ...(lstatSync(settingsFile, { throwIfNoEntry: false })?.isFile() ? ["--extensions", settingsFile] : []),
        ...item.attachments.flatMap((path) => ["--attach", path]),
        ...item.skills.flatMap((skill) => ["--skill", skill])];
      if (item.attachments.length) options.push("--send-attachments");
      if (item.learn) options.push("--learn");
      let line: { label: string; text: string } | undefined;
      try {
        await runCommand([session ? "resume" : "run", ...options, "--", ...(session ? [session] : []), item.text], {
          signal, profile: item.model, mediaProfile: item.media, instructions: item.agent.instructions, tools: item.agent.tools,
          text(value) {
            if (!line) { line = { label: "SCode", text: "" }; transcript.push(line); }
            line.text += value; invalidate();
          },
          ask: (title, taskSignal) => ask(title, {}, taskSignal),
          selectAgent: (task, taskSignal) => selectAgent(task, taskSignal, requireSession()),
          browserControl(resume) { browserResume = resume; },
          emit(type, data) { if (type.startsWith("experience.")) message(type, JSON.stringify(data)); },
          event(event) {
            const { type, payload } = event;
            if (type === "turn.queued" && !session) session = event.sessionId;
            if (type === "model.usage") { usage.input += Number(payload.input) || 0; usage.output += Number(payload.output) || 0; }
            if (type === "model.finished" && event.sessionId === session) line = undefined;
            if (type === "tool.proposed") message("Herramienta", String(payload.name));
            if (type === "tool.finished" && payload.ok === false) message("Resultado", JSON.stringify(payload.output));
            if (type === "task.started") message("Subagente", String(payload.taskId) + " en ejecución");
            if (type === "task.finished") message("Subagente", String(payload.taskId) + " · " + String(payload.status));
            if (type === "turn.finished" && event.sessionId === session && item.agent.mode !== "plan") message("Objetivo", String(payload.status) + " · " + String(payload.summary));
          },
        });
      } catch (error) { message("SCode", error instanceof Error ? error.message : String(error)); }
      finally { running = undefined; invalidate(); }
    }
  }

  function close() {
    lifetime.abort();
    if (modal?.kind !== "view") modal?.settle();
    exit();
  }

  const handle = (action: () => void | Promise<void>) => {
    void Promise.resolve().then(action).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) setStatus(error instanceof Error ? error.message : String(error));
    }).finally(invalidate);
  };

  function keypress(raw: string | undefined, key: Key = {}) {
    if (key.ctrl && key.name === "c") {
      if (modal && modal.kind !== "view") modal.settle();
      else if (running) { queued = []; running.abort(); }
      else close();
      return;
    }
    if (key.name === "escape") {
      if (modal?.kind === "view") modal = undefined;
      else if (modal) modal.settle();
      else if (running) running.abort();
    } else if (modal?.kind === "choice") {
      const list = searchItems(modal.items, modal.filter);
      if (key.name === "up") modal.selected = Math.max(0, modal.selected - 1);
      else if (key.name === "down") modal.selected = Math.min(Math.max(0, list.length - 1), modal.selected + 1);
      else if (key.name === "return" && list[modal.selected]) modal.settle(list[modal.selected]!.value);
      else if (key.name === "backspace") { modal.filter = [...modal.filter].slice(0, -1).join(""); modal.selected = 0; }
      else if (raw && !key.ctrl && !key.meta) {
        modal.filter += terminalText(raw).replace(/\n/g, ""); modal.selected = 0;
      }
    } else if (modal?.kind === "input") {
      if ((!modal.multiline && key.name === "return") || (modal.multiline && key.ctrl && key.name === "s")) modal.settle(modal.content);
      else if (modal.multiline && key.name === "return") {
        modal.content = modal.content.slice(0, modal.caret) + "\n" + modal.content.slice(modal.caret); modal.caret++;
      } else [modal.content, modal.caret] = edit(modal.content, modal.caret, raw, key, !!modal.multiline);
    } else if (modal?.kind === "view") {
      if (key.name === "up" || key.name === "pageup") modal.offset = Math.max(0, modal.offset - (key.name === "up" ? 1 : 10));
      if (key.name === "down" || key.name === "pagedown") modal.offset += key.name === "down" ? 1 : 10;
    } else if (key.ctrl && key.name === "p") handle(palette);
    else if (key.shift && key.name === "tab") switchAgent((activeIndex + 1) % agents.length);
    else if (key.name === "return" && !key.shift && !key.meta) handle(submit);
    else if (key.name === "pageup") scroll = Math.min(Math.max(0, transcript.reduce((n, item) => n + item.text.length, 0)), scroll + 8);
    else if (key.name === "pagedown") scroll = Math.max(0, scroll - 8);
    else [composer, caret] = edit(composer, caret, raw, key, true);
    invalidate();
  }

  const rawBefore = input.isRaw;
  emitKeypressEvents(input);
  input.setRawMode(true);
  input.resume();
  input.on("keypress", keypress);
  input.once("end", close);
  process.once("SIGTERM", close);
  output.on("resize", invalidate);
  output.write("\x1b[?1049h");
  try { draw(); await done; await job; }
  finally {
    clearTimeout(rendering);
    input.removeListener("keypress", keypress);
    input.removeListener("end", close);
    input.setRawMode(rawBefore);
    input.pause();
    output.removeListener("resize", invalidate);
    process.removeListener("SIGTERM", close);
    output.write("\x1b[0m\x1b[?25h\x1b[?1049l");
  }
  return 0;
}
