import { Database } from "bun:sqlite";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { factorySkills } from "./factory.ts";
import { canonicalFile, readBounded, sensitivePath, within } from "./scope.ts";

export type SkillScope = "factory" | "managed" | "personal" | "project" | "nested" | "added" | "plugin" | "shared" | "learned";
export type SkillVisibility = "on" | "name-only" | "user-invocable-only" | "off";

/**
 * Representa una skill disponible en el sistema.
 * Incluye metadatos, ubicación, ámbito y políticas de visibilidad.
 * Compatible con especificación en SCODE-CLI-ESPECIFICACION.md §6.
 */
export interface Skill {
  id: string;
  name: string;
  scope: SkillScope;
  description: string;
  directory?: string;
  argumentHint?: string;
  automatic: boolean;
  userInvocable: boolean;
  paths: string[];
  context: "inline" | "fork";
  agent?: string;
  model?: string;
  metadata: Record<string, unknown>;
  warning?: string;
  visibility: SkillVisibility;
}

/**
 * Representa una skill activa lista para ser ejecutada.
 * Incluye el contenido procesado y si requiere contexto dinámico.
 */
export interface ActiveSkill {
  skill: Skill;
  content: string;
  dynamicContext: boolean;
}

export interface SkillSource {
  scope: "managed" | "plugin" | "added" | "shared";
  directory: string;
  namespace?: string;
  pluginRoot?: string;
  pluginData?: string;
}

interface SkillLibraryOptions {
  root: string;
  dataDir: string;
  home?: string;
  scopes?: readonly SkillSource[];
  overrides?: Record<string, SkillVisibility>;
  disabled?: readonly string[];
}

interface Entry {
  skill: Skill;
  file?: string;
  body?: string;
  headerDigest?: string;
  lookup: string;
  scopeRoot?: string;
  pathBase?: string;
  pluginRoot?: string;
  pluginData?: string;
}

interface Invocation {
  automatic?: boolean;
  files?: readonly string[];
  sessionId?: string;
  effort?: string;
}

const maxSkillBytes = 256 * 1024;
const maxMetadataBytes = 64 * 1024;
const maxPackageBytes = 32 * 1024 * 1024;
// Precedencia de ámbitos: learned tiene la más alta prioridad
const precedence: Record<SkillScope, number> = { managed: 0, personal: 1, project: 2, nested: 3, added: 4, plugin: 5, shared: 6, learned: 7, factory: 8 };
const visibility = new Set(["on", "name-only", "user-invocable-only", "off"]);
const validName = /^[\p{L}\p{N}][\p{L}\p{N}._/-]*(?: [\p{L}\p{N}._/-]+)*$/u;
const packageName = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const omitted = new Set(["para", "with", "this", "that", "from", "como", "este", "esta", "about", "using"]);

function obj(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.flatMap((item) => str(item) ?? []) : typeof value === "string" ? value.split(/,\s*/).map((part) => part.trim()).filter(Boolean) : [];
}

/**
 * Decodifica el contenido de un archivo SKILL.md.
 * Extrae el frontmatter YAML y el cuerpo de la skill.
 * @param source Contenido completo del archivo
 * @returns Metadatos y cuerpo separados
 */
function decode(source: string): { metadata: Record<string, unknown>; body: string; warning?: string } {
  const normalized = source.replace(/^\uFEFF/, "");
  const header = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(normalized);
  if (!header || header.index !== 0) return { metadata: {}, body: normalized, ...(normalized.startsWith("---") ? { warning: "Frontmatter sin cierre." } : {}) };
  const body = normalized.slice(header[0].length);
  try {
    const yaml: unknown = Bun.YAML.parse(header[1] ?? "");
    if (yaml !== null && yaml !== undefined && (typeof yaml !== "object" || Array.isArray(yaml))) throw new Error();
    return { metadata: obj(yaml), body };
  } catch {
    return { metadata: {}, body, warning: "Frontmatter YAML inválido. Disponible como contenido manual." };
  }
}

function tokens(text: string): Set<string> {
  return new Set((text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((word) => !omitted.has(word)));
}

function argumentsOf(raw: string): string[] {
  return [...raw.matchAll(/(?:[^\s"'\\]|\\.|"[^"]*"|'[^']*')+/g)].map(([value]) => value!.replace(/"([^"]*)"|'([^']*)'|\\(.)/g, (_match, double, single, escaped) => double ?? single ?? escaped));
}

function substitute(body: string, args: string, vars: Record<string, string | undefined>, names: string[]): string {
  let consumed = false;
  const positional = argumentsOf(args);
  const output = body.replace(/\\?\$(ARGUMENTS(?:\[(\d+)\])?|\d+|[a-zA-Z_][\w-]*)/g,
    (token, arg: string, index: string | undefined) => {
      const nameIndex = names.indexOf(arg);
      const value = arg === "ARGUMENTS" ? args : index !== undefined ? positional[Number(index)] : /^\d+$/.test(arg) ? positional[Number(arg)] : nameIndex >= 0 ? positional[nameIndex] ?? "" : undefined;
      if (value === undefined) return token;
      if (token.startsWith("\\")) return token.slice(1);
      consumed = true;
      return value;
    });
  const complete = args && !consumed ? output + "\n\nARGUMENTS: " + args : output;
  return complete.replace(/\$\{(CLAUDE_[A-Z_]+)\}/g, (token, variable: string) => vars[variable] ?? token);
}

function readUtf8(root: string, path: string, maximum = maxSkillBytes): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(readBounded(canonicalFile(root, path), maximum));
}

function skillFile(file: string, lookup: string, scope: SkillScope, scopeRoot: string, pathBase: string | undefined, source?: SkillSource): Entry | undefined {
  if (!validName.test(lookup) || lookup.length > 128) return;
  const header = readBounded(canonicalFile(scopeRoot, file), maxSkillBytes, maxMetadataBytes);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(header, { stream: header.length === maxMetadataBytes });
  const { metadata, warning } = decode(text);
  const name = str(metadata.name) ?? lookup;
  if (name.length > 128 || !validName.test(name)) return;
  const prefix = source?.namespace ? source.namespace + ":" : "";
  return {
    file, lookup: prefix + lookup, scopeRoot, pathBase, headerDigest: new Bun.CryptoHasher("sha256").update(header).digest("hex"),
    pluginRoot: source?.pluginRoot, pluginData: source?.pluginData,
    skill: {
      id: prefix + name, name, scope, description: str(metadata.description)?.slice(0, 1024) ?? "", directory: dirname(file),
      argumentHint: str(metadata["argument-hint"]), automatic: !warning && metadata["disable-model-invocation"] !== true,
      userInvocable: metadata["user-invocable"] !== false, paths: list(metadata.paths), context: metadata.context === "fork" ? "fork" : "inline",
      agent: str(metadata.agent), model: str(metadata.model), metadata, visibility: "on", warning,
    },
  };
}

function children(directory: string) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

function matchesPaths(entry: Entry, files: readonly string[], root: string): boolean {
  if (!entry.pathBase && !entry.skill.paths.length) return true;
  return files.some((file) => {
    const path = resolve(root, file);
    if (!within(root, path) || (entry.pathBase && !within(entry.pathBase, path))) return false;
    const key = relative(root, path).replaceAll("\\", "/");
    return !entry.skill.paths.length || entry.skill.paths.some((pattern) => {
      try { return new Bun.Glob(pattern.replace(/^\//, "")).match(key); } catch { return false; }
    });
  });
}

function copyPackage(source: string, destination: string): void {
  let files = 0;
  let total = 0;
  function copy(dir: string, target: string, depth: number) {
    if (depth > 32) throw new Error("El paquete supera la profundidad permitida.");
    mkdirSync(target, { mode: 0o700 });
    for (const item of children(dir)) {
      const file = join(dir, item.name);
      if (item.isSymbolicLink() || sensitivePath(relative(source, file))) throw new Error("El paquete contiene rutas no autorizadas.");
      if (item.isDirectory()) {
        copy(canonicalFile(source, file), join(target, item.name), depth + 1);
        continue;
      }
      if (!item.isFile() || ++files > 2048) throw new Error("El paquete supera los límites de importación.");
      const authorized = canonicalFile(source, file);
      const bytes = readBounded(authorized, maxPackageBytes - total);
      total += bytes.length;
      writeFileSync(join(target, item.name), bytes, { mode: 0o600 | (lstatSync(authorized).mode & 0o100), flag: "wx" });
    }
  }
  if (existsSync(destination)) throw new Error("El destino de la skill ya existe.");
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = mkdtempSync(join(dirname(destination), ".scode-skill-"));
  try {
    copy(source, join(temporary, "package"), 0);
    renameSync(join(temporary, "package"), destination);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

/**
 * Determina el directorio donde se almacenan las skills aprendidas para un ámbito dado.
 * @param dataDir Directorio base de datos
 * @param scope Ámbito (opcional)
 * @returns Ruta del directorio de skills aprendidas
 */
export function learnedSkillsDirectory(dataDir: string, scope?: string): string {
  return scope ? join(dataDir, "learned-skills", new Bun.CryptoHasher("sha256").update(scope).digest("hex")) : join(dataDir, "learned-skills", "personal");
}

export class SkillLibrary {
  private readonly root: string;
  private readonly dataDir: string;
  private readonly home: string;
  readonly diagnostics: string[] = [];
  
  constructor(private readonly options: SkillLibraryOptions) {
    this.root = realpathSync(options.root);
    this.dataDir = resolve(options.dataDir);
    this.home = options.home ?? homedir();
  }

  private get settingsPath() { return join(this.dataDir, "skill-overrides.json"); }

  private loadSettings(path: string, root = this.dataDir): Record<string, unknown> {
    if (!existsSync(path)) return {};
    try {
      return obj(JSON.parse(readUtf8(root, path)));
    } catch {
      this.diagnostics.push("No se pudieron leer las opciones de skills: " + basename(path));
      return {};
    }
  }

  /**
   * Descubre todas las skills disponibles en los diferentes ámbitos.
   * Incluye skills de fábrica, personales, de proyecto, plugins y aprendidas.
   * Aplica políticas de visibilidad y resolución de conflictos por precedencia.
   * @param files Archivos seleccionados para filtrar skills por ruta
   * @returns Entradas descubiertas e índice para búsqueda rápida
   */
  private discover(files: readonly string[] = []): { entries: Entry[]; index: Map<string, Entry> } {
    this.diagnostics.length = 0;
    const entries: Entry[] = [];
    function add(entry: Entry | undefined) { if (entry) entries.push(entry); }
    const read = (file: string, lookup: string, scope: SkillScope, boundary: string, pathBase?: string, source?: SkillSource) => {
      try {
        if (existsSync(file)) add(skillFile(file, lookup, scope, boundary, pathBase, source));
      } catch {
        this.diagnostics.push("No se pudo cargar la skill " + lookup + " (" + scope + ").");
      }
    };
    const scan = (directory: string, scope: SkillScope, boundary: string, pathBase?: string, source?: SkillSource) => {
      if (!existsSync(directory)) return;
      try {
        canonicalFile(boundary, directory);
        if (source?.scope === "plugin" && source.namespace) read(join(directory, "SKILL.md"), source.namespace, scope, boundary, pathBase, { ...source, namespace: undefined });
        for (const item of children(directory).slice(0, 2048)) {
          if (!item.isDirectory() || item.name.startsWith(".")) continue;
          read(join(directory, item.name, "SKILL.md"), item.name, scope, boundary, pathBase, source);
        }
      } catch {
        this.diagnostics.push("No se pudo inspeccionar un catálogo de ámbito " + scope + ".");
      }
    };
    const scanWorkspace = (base: string, scope: SkillScope, prefix?: string) => {
      const boundary = base === this.root || scope === "nested" ? this.root : base;
      const source: SkillSource | undefined = prefix ? { scope: "added", directory: base, namespace: prefix } : undefined;
      for (const folder of [".scode", ".claude"]) {
        scan(join(base, folder, "skills"), scope, boundary, scope === "nested" ? base : undefined, source);
        const commands = join(base, folder, "commands");
        const walk = (directory: string, path: string, depth: number) => {
          if (depth > 8 || !existsSync(directory)) return;
          try { canonicalFile(boundary, directory); } catch { return; }
          if (entries.length > 4096) return;
          for (const item of children(directory).slice(0, 2048)) {
            const file = join(directory, item.name);
            if (item.isDirectory() && !item.name.startsWith(".")) walk(file, path + item.name + ":", depth + 1);
            else if (item.isFile() && extname(item.name) === ".md") {
              const legacy = path + basename(item.name, ".md");
              const namespace = [source?.namespace, legacy.split(":").slice(0, -1).join(":")].filter(Boolean).join(":");
              read(file, legacy.split(":").at(-1)!, scope, boundary, scope === "nested" ? base : undefined, namespace ? { scope: "added", directory: base, namespace } : undefined);
            }
          }
        };
        walk(commands, "", 0);
      }
    };
    for (const source of this.options.scopes ?? []) {
      if (source.scope === "added") scanWorkspace(resolve(source.directory), "added", source.namespace ?? basename(resolve(source.directory)));
      else scan(source.directory, source.scope, source.directory, undefined, source);
    }
    scan(join(this.dataDir, "skills"), "personal", this.dataDir);
    scanWorkspace(this.home, "personal");
    scan(join(this.home, ".claude", "skills", "synced"), "shared", this.home, undefined, { scope: "shared", directory: this.home, namespace: "shared" });
    scanWorkspace(this.root, "project");
    const visited = new Set<string>();
    for (const file of files) {
      const path = resolve(this.root, file);
      if (!within(this.root, path)) continue;
      for (let directory = dirname(path); directory !== this.root; directory = dirname(directory)) {
        if (visited.has(directory) || !within(this.root, directory)) break;
        visited.add(directory);
        scanWorkspace(directory, "nested", relative(this.root, directory).replaceAll("\\", "/"));
      }
    }
    // Descubrimiento de skills aprendidas desde la base de datos
    const learned = join(this.dataDir, "experience.sqlite");
    if (existsSync(learned)) {
      try {
        if (!lstatSync(learned).isFile()) throw new Error();
        const db = new Database(learned, { readonly: true, strict: true });
        try {
          const active = db.query<{ id: string; name: string; scope: string; version: number }, [string]>(
            "SELECT id,name,scope,version FROM experience WHERE scope IN ('',?) AND status='active'",
          ).all(this.root);
          for (const { id, name, scope, version } of active) {
            if (!packageName.test(name)) continue;
            const directory = learnedSkillsDirectory(this.dataDir, scope || undefined);
            const file = join(directory, name, "SKILL.md");
            if (!existsSync(file)) continue;
            const entry = skillFile(file, name, "learned", this.dataDir, undefined);
            // Verificación de consistencia con base de datos
            if (!entry || entry.skill.name !== name || obj(entry.skill.metadata.metadata)["experience-id"] !== id ||
              obj(entry.skill.metadata.metadata).version !== String(version)) {
              this.diagnostics.push("La skill aprendida " + name + " no coincide con la versión activa.");
              continue;
            }
            add(entry);
          }
        } finally {
          db.close();
        }
      } catch {
        this.diagnostics.push("No se pudo consultar la memoria de skills aprendidas.");
      }
    }
    // Skills de fábrica siempre disponibles
    for (const [name, description, body] of factorySkills) add({
      lookup: name, body,
      skill: { id: name, name, description, scope: "factory", automatic: true, userInvocable: true, paths: [], context: "inline", metadata: {}, visibility: "on" },
    });

    const overrides = {
      ...obj(this.loadSettings(join(this.home, ".claude", "settings.json"), this.home).skillOverrides),
      ...obj(this.loadSettings(join(this.root, ".claude", "settings.json"), this.root).skillOverrides),
      ...obj(this.loadSettings(join(this.root, ".claude", "settings.local.json"), this.root).skillOverrides),
      ...this.options.overrides,
      ...this.loadSettings(this.settingsPath),
    };
    for (const name of this.options.disabled ?? []) overrides[name] = "off";
    // Ordenamiento por precedencia de ámbito
    entries.sort((a, b) => precedence[a.skill.scope] - precedence[b.skill.scope] || Number(a.file?.includes("commands") ?? false) - Number(b.file?.includes("commands") ?? false));
    const index = new Map<string, Entry>();
    const effective: Entry[] = [];
    for (const entry of entries) {
      const id = entry.skill.id;
      const setting = overrides[id] ?? overrides[entry.lookup];
      if (typeof setting === "string" && visibility.has(setting)) entry.skill.visibility = setting as SkillVisibility;
      if (index.has(id)) continue;
      index.set(id, entry);
      if (!index.has(entry.lookup)) index.set(entry.lookup, entry);
      effective.push(entry);
    }
    return { entries: effective, index };
  }

  /**
   * Obtiene un catálogo de todas las skills disponibles.
   * @param files Archivos seleccionados para filtrar skills por ruta
   * @returns Lista de skills disponibles
   */
  catalog(files?: readonly string[]): Skill[] {
    return this.discover(files).entries.map(({ skill }) => skill);
  }

  /**
   * Renderiza una skill para su ejecución.
   * Aplica substituciones de argumentos y verifica permisos.
   * @param entry Entrada de la skill
   * @param args Argumentos proporcionados
   * @param options Opciones de invocación
   * @returns Skill activa lista para ejecutar
   */
  private render(entry: Entry, args: string, options: Invocation): ActiveSkill {
    const { skill } = entry;
    // Verificación de visibilidad y permisos de invocación
    if (skill.visibility === "off" || (options.automatic ? !skill.automatic || skill.visibility === "user-invocable-only" : !skill.userInvocable)) {
      throw new Error("La skill no admite esta forma de invocación.");
    }
    if (options.automatic && !matchesPaths(entry, options.files ?? [], this.root)) throw new Error("La skill no se aplica a las rutas seleccionadas.");
    let body = entry.body ?? "";
    // Verificación de integridad del archivo fuente
    if (entry.file && entry.scopeRoot) {
      const bytes = readBounded(canonicalFile(entry.scopeRoot, entry.file), maxSkillBytes);
      const current = new Bun.CryptoHasher("sha256").update(bytes.subarray(0, maxMetadataBytes)).digest("hex");
      if (current !== entry.headerDigest) throw new Error("La skill cambió durante la activación.");
      body = decode(new TextDecoder("utf-8", { fatal: true }).decode(bytes)).body;
    }
    // Substitución de variables y argumentos
    const content = substitute(body, args, {
      CLAUDE_SESSION_ID: options.sessionId, CLAUDE_EFFORT: options.effort, CLAUDE_SKILL_DIR: skill.directory,
      CLAUDE_PROJECT_DIR: this.root, CLAUDE_PLUGIN_ROOT: entry.pluginRoot, CLAUDE_PLUGIN_DATA: entry.pluginData,
    }, list(skill.metadata.arguments));
    return { skill, content, dynamicContext: /!\x60[^\x60]+\x60|^\x60{3}!/m.test(content) };
  }

  /**
   * Activa una skill por su ID para ser ejecutada.
   * @param id Identificador de la skill
   * @param args Argumentos para la skill
   * @param options Opciones de invocación
   * @returns Skill activa lista para ejecutar
   */
  activate(id: string, args = "", options: Invocation = {}): ActiveSkill {
    const entry = this.discover(options.files).index.get(id.replace(/^\//, ""));
    if (!entry) throw new Error("Skill no disponible: " + id);
    return this.render(entry, args, options);
  }

  /**
   * Selecciona automáticamente las mejores skills para un objetivo dado.
   * Basado en coincidencia de tokens en nombre y descripción.
   * @param goal Objetivo del usuario
   * @param files Archivos seleccionados
   * @param limit Límite de skills a retornar
   * @returns Lista de skills candidatas ordenadas por relevancia
   */
  route(goal: string, files: readonly string[] = [], limit = 3): ActiveSkill[] {
    if (!Number.isSafeInteger(limit) || limit < 0 || limit > 16) throw new RangeError("Límite de skills inválido.");
    const query = tokens(goal);
    const score = (entry: Entry) => {
      const name = tokens(entry.skill.name);
      const description = entry.skill.visibility === "name-only" ? new Set<string>() : tokens(entry.skill.description);
      return [...query].reduce((total, token) => total + (name.has(token) ? 4 : description.has(token) ? 1 : 0), entry.skill.paths.length ? 1 : 0);
    };
    return this.discover(files).entries.filter((entry) => entry.skill.automatic && entry.skill.visibility !== "off"
      && entry.skill.visibility !== "user-invocable-only" && matchesPaths(entry, files, this.root))
      .map((entry) => ({ entry, score: score(entry) })).filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score).slice(0, limit).map(({ entry }) => this.render(entry, "", { automatic: true, files }));
  }

  /**
   * Cambia la visibilidad de una skill.
   * @param id Identificador de la skill
   * @param state Nuevo estado de visibilidad
   */
  setVisibility(id: string, state: SkillVisibility): void {
    if (!id || !visibility.has(state)) throw new Error("Estado de skill inválido.");
    const previous = this.loadSettings(this.settingsPath);
    mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    const temporary = join(this.dataDir, ".skill-overrides-" + crypto.randomUUID());
    try {
      writeFileSync(temporary, JSON.stringify({ ...previous, [id]: state }, null, 2), { mode: 0o600, flag: "wx" });
      renameSync(temporary, this.settingsPath);
    } finally {
      rmSync(temporary, { force: true });
    }
  }

  /**
   * Desactiva completamente una skill.
   * @param id Identificador de la skill
   */
  disable(id: string): void { this.setVisibility(id, "off"); }

  /**
   * Instala una skill desde un directorio local.
   * Copia el paquete de skill y lo registra.
   * @param source Directorio fuente del paquete
   * @returns Skill instalada
   */
  install(source: string): Skill {
    const absolute = realpathSync(source);
    const name = basename(absolute);
    if (!packageName.test(name)) throw new Error("Nombre de paquete inválido.");
    const entry = skillFile(join(absolute, "SKILL.md"), name, "personal", absolute, undefined);
    if (!entry || entry.skill.warning) throw new Error("El paquete no ofrece una skill válida.");
    const targetRoot = join(this.dataDir, "skills");
    mkdirSync(targetRoot, { recursive: true, mode: 0o700 });
    const target = join(canonicalFile(this.dataDir, targetRoot), name);
    copyPackage(absolute, target);
    return { ...entry.skill, directory: target };
  }

  /**
   * Exporta una skill a un directorio local.
   * @param id Identificador de la skill
   * @param destination Directorio destino
   */
  export(id: string, destination: string): void {
    const entry = this.discover().index.get(id);
    if (!entry || entry.skill.visibility === "off") throw new Error("Skill no disponible: " + id);
    const path = resolve(destination);
    if (entry.file && entry.scopeRoot && basename(entry.file) === "SKILL.md") {
      copyPackage(canonicalFile(entry.scopeRoot, dirname(entry.file)), path);
      return;
    }
    mkdirSync(path, { mode: 0o700 });
    writeFileSync(join(path, "SKILL.md"), entry.file ? readBounded(canonicalFile(entry.scopeRoot!, entry.file), maxSkillBytes) : formatSkill(entry.skill.name, entry.skill.description, entry.body ?? ""), { mode: 0o600, flag: "wx" });
  }

  /**
   * Obtiene un recurso asociado a una skill.
   * @param id Identificador de la skill
   * @param file Ruta relativa del recurso
   * @param files Archivos seleccionados (para verificar rutas)
   * @returns Ruta y contenido del recurso
   */
  resource(id: string, file: string, files?: readonly string[]): { path: string; bytes: Uint8Array } {
    const entry = this.discover(files).index.get(id);
    if (!entry?.skill.directory || !entry.scopeRoot || entry.skill.visibility === "off" || sensitivePath(file)) throw new Error("Recurso de skill no autorizado.");
    const directory = canonicalFile(entry.scopeRoot, entry.skill.directory);
    const path = canonicalFile(directory, file);
    if (sensitivePath(relative(directory, path))) throw new Error("Recurso de skill no autorizado.");
    return { path, bytes: readBounded(path, maxSkillBytes) };
  }
}

/**
 * Formatea el contenido de un archivo SKILL.md con frontmatter YAML.
 * @param name Nombre de la skill
 * @param description Descripción
 * @param body Cuerpo de la skill
 * @param metadata Metadatos adicionales
 * @returns Contenido formateado
 */
export function formatSkill(name: string, description: string, body: string, metadata?: Record<string, string>): string {
  return "---\n" + Bun.YAML.stringify({ name, description, ...(metadata ? { metadata } : {}) }).trimEnd() + "\n---\n\n" + body.trim() + "\n";
}

/**
 * Expande comandos dinámicos dentro del contenido de una skill.
 * Ejecuta comandos marcados con `!`y los reemplaza por su salida.
 * @param active Skill activa
 * @param execute Función para ejecutar comandos
 * @returns Contenido expandido
 */
export async function expandSkillCommands(active: ActiveSkill, execute: (command: string, shell: "bash" | "powershell") => Promise<string>): Promise<string> {
  const pattern = /\x60{3}!\r?\n([\s\S]*?)\r?\n\x60{3}|!\x60([^\x60]+)\x60/g;
  let content = "";
  let end = 0;
  const shell = active.skill.metadata.shell === "powershell" ? "powershell" : "bash";
  for (const match of active.content.matchAll(pattern)) {
    const start = match.index;
    content += active.content.slice(end, start) + await execute((match[1] ?? match[2] ?? "").trim(), shell);
    end = start + match[0].length;
  }
  return content + active.content.slice(end);
}