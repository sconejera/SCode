import { lstatSync } from "node:fs";
import { dirname } from "node:path";
import type { JsonObject, Tool, ToolContext, ToolResult } from "../../core/src/contracts.ts";
import { runPiped } from "../../platform/src/process.ts";
import { workspacePath } from "./filesystem.ts";

const text = { type: "string" };
const flag = { type: "boolean" };
const path = { type: "string", minLength: 1, maxLength: 1024 };
const timeoutMs = { type: "integer", minimum: 1, maximum: 300_000 };

function string(args: JsonObject, name: string, fallback?: string): string | undefined {
  const value = args[name] ?? fallback;
  if (value !== undefined && typeof value !== "string") throw new Error("Argumento de texto no válido: " + name);
  return value;
}

function ref(args: JsonObject, name: string, fallback?: string): string | undefined {
  const value = string(args, name, fallback);
  if (value !== undefined && (!value || value.startsWith("-") || /[\x00-\x1f]/u.test(value))) {
    throw new Error("Referencia Git no válida: " + name);
  }
  return value;
}

function required(value: string | undefined, label: string): string {
  if (!value?.trim()) throw new Error("Falta " + label + " para Git.");
  return value;
}

function boolean(args: JsonObject, name: string, fallback = false): boolean {
  const value = args[name] ?? fallback;
  if (typeof value !== "boolean") throw new Error("Argumento booleano no válido: " + name);
  return value;
}

function integer(args: JsonObject, name: string, fallback: number, max: number): number {
  const value = args[name] ?? fallback;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error("Argumento numérico fuera de límite: " + name);
  }
  return value;
}

function paths(file: string | undefined): string[] {
  return file ? ["--", file] : [];
}

function status(stdout: string): JsonObject {
  let branch = "";
  let ahead = 0;
  let behind = 0;
  const untracked: string[] = [];
  const modified: string[] = [];
  const added: string[] = [];
  const deleted: string[] = [];
  const renamed: string[] = [];
  const copied: string[] = [];
  const records = stdout.split("\0");
  for (let index = 0; index < records.length; index++) {
    const record = records[index]!;
    if (record.startsWith("## ")) {
      const label = record.slice(3).replace(/^(?:No commits yet on |Initial commit on )/u, "");
      branch = label.split(/\.\.\.| \[/u, 1)[0] ?? "";
      ahead = Number(label.match(/\bahead (\d+)/u)?.[1] ?? 0);
      behind = Number(label.match(/\bbehind (\d+)/u)?.[1] ?? 0);
      continue;
    }
    if (record.length < 4) continue;
    const code = record.slice(0, 2);
    const file = record.slice(3);
    if (code === "??") untracked.push(file);
    if (code.includes("M")) modified.push(file);
    if (code.includes("A")) added.push(file);
    if (code.includes("D")) deleted.push(file);
    if (code.includes("R")) renamed.push(file);
    if (code.includes("C")) copied.push(file);
    if (/[RC]/u.test(code)) index++;
  }
  return { branch, ahead, behind, untracked, modified, added, deleted, renamed, copied };
}

async function runGit(command: string, args: JsonObject, toolArgs: string[], context: ToolContext): Promise<ToolResult> {
  const root = workspacePath(context.root, ".");
  const cwd = workspacePath(root, string(args, "cwd", ".")!);
  if (!lstatSync(cwd).isDirectory()) throw new Error("cwd debe ser un directorio.");
  const file = command === "log" ? string(args, "path")
    : ["add", "diff", "checkout", "reset"].includes(command) ? string(args, "filePath") : undefined;
  if (file && !(command === "add" && boolean(args, "all"))) workspacePath(cwd, file, true);
  const env: Record<string, string> = {
    GIT_OPTIONAL_LOCKS: "0", GIT_CEILING_DIRECTORIES: dirname(root), GIT_TERMINAL_PROMPT: "0", GIT_PAGER: "",
  };
  for (const key of ["HOME", "XDG_CONFIG_HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SSH_AUTH_SOCK"]) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  const result = await runPiped({
    argv: ["git", "--literal-pathspecs", "-c", "core.fsmonitor=false", command, ...toolArgs],
    cwd, env, signal: context.signal, timeoutMs: integer(args, "timeoutMs", 30_000, 300_000),
    maxOutputBytes: 1024 * 1024,
  });
  const ok = result.exitCode === 0 && result.stopReason === null && result.outputDrained;
  return { ok, output: { ...result, ...(ok && command === "status" ? status(result.stdout) : {}) } };
}

function tool(
  command: string, description: string, options: JsonObject,
  argumentsFor: (args: JsonObject) => string[], requiredOptions: string[] = [],
): Tool {
  return {
    name: "git_" + command, description, effect: "process",
    schema: { type: "object", properties: { cwd: path, timeoutMs, ...options }, required: requiredOptions, additionalProperties: false },
    run(args, context) { return runGit(command, args, argumentsFor(args), context); },
  };
}

export function gitTools(): Tool[] {
  return [
    tool("status", "Muestra la rama y cambios del repositorio.", {},
      () => ["--porcelain=v1", "-z", "--branch", "--untracked-files=all"]),
    tool("diff", "Muestra diferencias del árbol de trabajo o del índice.", { staged: flag, filePath: path },
      (args) => ["--no-ext-diff", "--no-textconv", ...(boolean(args, "staged") ? ["--cached"] : []), ...paths(string(args, "filePath"))]),
    tool("commit", "Registra cambios con un mensaje de commit.", { message: { ...text, minLength: 1 }, allowEmpty: flag },
      (args) => ["-m", required(string(args, "message"), "el mensaje"), ...(boolean(args, "allowEmpty") ? ["--allow-empty"] : [])], ["message"]),
    tool("push", "Publica referencias en un remoto.", { remote: text, branch: text, setUpstream: flag, force: flag },
      (args) => [...(boolean(args, "setUpstream") ? ["-u"] : []), ...(boolean(args, "force") ? ["--force"] : []),
        ref(args, "remote", "origin")!, ...(ref(args, "branch") ? [ref(args, "branch")!] : [])]),
    tool("pull", "Incorpora cambios de un remoto.", { remote: text, branch: text, rebase: flag },
      (args) => [...(boolean(args, "rebase") ? ["--rebase"] : []), ref(args, "remote", "origin")!,
        ...(ref(args, "branch") ? [ref(args, "branch")!] : [])]),
    tool("checkout", "Cambia de rama o restaura un archivo.", { branch: text, filePath: path, create: flag },
      (args) => {
        const branch = ref(args, "branch");
        const file = string(args, "filePath");
        if (!branch && !file) throw new Error("Para checkout indica rama o archivo.");
        return [...(branch ? [...(boolean(args, "create") ? ["-b"] : []), branch] : []), ...paths(file)];
      }),
    tool("log", "Muestra historial de commits.", { limit: { type: "integer", minimum: 1, maximum: 100 }, format: text,
      branch: text, author: text, since: text, path },
      (args) => {
        const branch = ref(args, "branch");
        const author = string(args, "author");
        const since = string(args, "since");
        return ["--max-count=" + integer(args, "limit", 10, 100), "--format=" + string(args, "format", "fuller"),
          ...(author ? ["--author=" + author] : []), ...(since ? ["--since=" + since] : []),
          ...(branch ? [branch] : []), ...paths(string(args, "path"))];
      }),
    tool("branch", "Lista, crea, mueve o elimina ramas.", { list: flag, create: text, delete: text, move: text, force: flag },
      (args) => {
        const create = ref(args, "create");
        const remove = ref(args, "delete");
        const move = ref(args, "move");
        if (create) return [create];
        if (remove) return [boolean(args, "force") ? "-D" : "-d", remove];
        if (move) return [boolean(args, "force") ? "-M" : "-m", move];
        return boolean(args, "list", true) ? ["-v"] : [];
      }),
    tool("merge", "Fusiona una rama o revisión.", { branch: text, noCommit: flag, squash: flag, noFastForward: flag },
      (args) => [...(boolean(args, "noCommit") ? ["--no-commit"] : []), ...(boolean(args, "squash") ? ["--squash"] : []),
        ...(boolean(args, "noFastForward") ? ["--no-ff"] : []), required(ref(args, "branch"), "la rama")], ["branch"]),
    tool("add", "Añade cambios al índice.", { filePath: path, all: flag },
      (args) => boolean(args, "all") ? ["--all"] : paths(string(args, "filePath", "."))),
    tool("reset", "Restablece el índice o HEAD al destino indicado.", { mode: { type: "string", enum: ["soft", "mixed", "hard"] }, commit: text, filePath: path },
      (args) => {
        const mode = string(args, "mode", "mixed")!;
        if (!["soft", "mixed", "hard"].includes(mode)) throw new Error("Modo de reset no válido.");
        const commit = ref(args, "commit", "HEAD")!;
        const file = string(args, "filePath");
        if (!file) return ["--" + mode, commit];
        if (mode !== "mixed") throw new Error("El reset de archivo acepta el modo mixed.");
        return [commit, "--", file];
      }),
    tool("remote", "Lista, agrega o elimina remotos.", { action: { type: "string", enum: ["list", "add", "remove"] }, name: text, url: text },
      (args) => {
        const action = string(args, "action", "list");
        if (action === "list") return ["-v"];
        if (action === "add") return ["add", required(ref(args, "name"), "el nombre"), required(ref(args, "url"), "la URL")];
        if (action === "remove") return ["remove", required(ref(args, "name"), "el nombre")];
        throw new Error("Acción de remoto no válida.");
      }),
    tool("stash", "Guarda, recupera, lista o elimina cambios en stash.", { action: { type: "string", enum: ["save", "pop", "list", "drop"] }, message: text, stashRef: text },
      (args) => {
        const action = string(args, "action", "save");
        const message = string(args, "message");
        const stash = ref(args, "stashRef");
        if (action === "save") return ["push", ...(message ? ["-m", message] : [])];
        if (action === "list") return ["list"];
        if (action === "pop" || action === "drop") return [action, ...(stash ? [stash] : [])];
        throw new Error("Acción de stash no válida.");
      }),
    tool("fetch", "Descarga referencias de remotos.", { remote: text, prune: flag, all: flag },
      (args) => {
        const all = boolean(args, "all");
        const remote = ref(args, "remote");
        return [...(boolean(args, "prune") ? ["--prune"] : []), ...(all ? ["--all"] : remote ? [remote] : [])];
      }),
    tool("tag", "Lista, crea o elimina etiquetas.", { list: flag, create: text, delete: text, message: text, annotated: flag },
      (args) => {
        const create = ref(args, "create");
        const remove = ref(args, "delete");
        const message = string(args, "message");
        if (create) return [...(boolean(args, "annotated") || message ? ["-a"] : []), ...(message ? ["-m", message] : []), create];
        if (remove) return ["-d", remove];
        return boolean(args, "list", true) ? [] : ["-l"];
      }),
  ];
}
