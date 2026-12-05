import { lstatSync, opendirSync } from "node:fs";
import { devNull } from "node:os";
import { dirname, join } from "node:path";
import type { JsonObject, Json, Tool, ToolContext, ToolResult } from "../../core/src/contracts.ts";
import { runPiped } from "../../platform/src/process.ts";
import { decodeText, hashBytes, portablePath, readWorkspaceFile, replaceFile, workspacePath } from "./filesystem.ts";
import { createWorkspacePolicy, isOperationAllowed } from "./security.ts";

export { restoreFiles } from "./filesystem.ts";

function objectSchema(properties: JsonObject, required: string[] = []): JsonObject {
  return { type: "object", properties, required, additionalProperties: false };
}

const pathSchema = { type: "string", minLength: 1, maxLength: 1024 };
const scopeSchema = { path: pathSchema, glob: { type: "string", maxLength: 300 } };
const maxVisit = 10_000;
const ignored = new Set([".git", "node_modules"]);
const ok = (output: Json): ToolResult => ({ ok: true, output });

function text(args: JsonObject, key: string, fallback?: string): string {
  const value = args[key] ?? fallback;
  if (typeof value !== "string") throw new Error("Argumento de texto no válido: " + key);
  return value;
}

function integer(args: JsonObject, key: string, fallback: number, max: number): number {
  const value = args[key] ?? fallback;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error("Argumento numérico fuera de límite: " + key);
  }
  return value;
}

function visit(
  args: JsonObject, context: ToolContext, consume: (path: string, isDirectory: boolean) => boolean,
): { visited: number; truncated: boolean } {
  const path = text(args, "path", ".");
  const glob = new Bun.Glob(text(args, "glob", "**"));
  const depth = integer(args, "depth", 8, 32);
  const start = workspacePath(context.root, path);
  let visited = 0;
  
  // Create security policy for this operation
  const policy = createWorkspacePolicy(context.root);
  
  function walk(target: string, level: number): boolean {
    // Security check for read access
    if (!isOperationAllowed(policy, portablePath(context.root, target), "read")) {
      throw new Error("Acceso denegado a: " + target);
    }
    
    const cd = workspacePath(context.root, portablePath(context.root, target));
    const directory = opendirSync(cd);
    try {
      for (let entry = directory.readSync(); entry; entry = directory.readSync()) {
        context.signal.throwIfAborted();
        if (++visited > maxVisit) return false;
        if (ignored.has(entry.name.toLowerCase()) || entry.name.startsWith(".scode-") || entry.isSymbolicLink()) continue;
        const child = join(cd, entry.name);
        if (!entry.isDirectory() && !entry.isFile()) continue;
        if (glob.match(portablePath(start, child)) && !consume(portablePath(context.root, child), entry.isDirectory())) {
          return false;
        }
        if (entry.isDirectory() && level < depth && !walk(child, level + 1)) return false;
      }
      return true;
    } finally {
      directory.closeSync();
    }
  }
  const completed = walk(start, 1);
  return { visited: Math.min(visited, maxVisit), truncated: !completed };
}

async function run(args: JsonObject, context: ToolContext, fixed?: string[]): Promise<ToolResult> {
  const program = fixed ? "git" : text(args, "program");
  const parameters = fixed ?? args.argv ?? [];
  if (!program || !Array.isArray(parameters) || !parameters.every((parameter) => typeof parameter === "string")) {
    throw new Error("Se requiere un programa con argumentos separados.");
  }
  const cwd = fixed ? workspacePath(context.root, ".") : workspacePath(context.root, text(args, "cwd", "."));
  if (!lstatSync(cwd).isDirectory()) throw new Error("cwd debe ser un directorio.");
  
  // Enhanced security: validate program execution
  if (!fixed && program !== "git") {
    // For non-fixed (user-specified) programs, apply additional restrictions
    if (!program.startsWith(".") && !program.includes(join(context.root, ""))) {
      // Only allow executing programs within the workspace or explicitly fixed programs
      throw new Error("Solo se permiten programas dentro del workspace o comandos fijos permitidos.");
    }
  }
  
  const env = fixed ? {
    GIT_OPTIONAL_LOCKS: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull,
    GIT_CEILING_DIRECTORIES: dirname(cwd), GIT_TERMINAL_PROMPT: "0", GIT_PAGER: "",
  } : undefined;
  const result = await runPiped({
    argv: fixed ? [program, "-c", "core.fsmonitor=false", ...parameters] : [program, ...parameters],
    cwd, env, signal: context.signal, maxOutputBytes: 64 * 1024,
    timeoutMs: integer(args, "timeoutMs", 30_000, 600_000),
    // Apply security restrictions for user processes
    ...(fixed ? {} : {
      readOnlyFs: args.readOnly === true,
      permissions: {
        readFile: true,
        writeFile: !args.readOnly,
        network: args.network === true,
        exec: fixed === undefined
      }
    })
  });
  return { ok: result.exitCode === 0 && result.stopReason === null && result.outputDrained, output: result };
}

function patchFile(args: JsonObject, context: ToolContext): ToolResult {
  const path = text(args, "path");
  const hash = args.expectedHash;
  if (hash !== null && (typeof hash !== "string" || !/^[a-f0-9]{64}$/u.test(hash))) {
    throw new Error("Se requiere expectedHash en SHA-256 o null para creación.");
  }
  let next: Buffer | null;
  if (args.operation === "delete") {
    next = null;
  } else if (args.operation === "write") {
    if (hash !== null) decodeText(readWorkspaceFile(context.root, path).bytes);
    next = Buffer.from(text(args, "content"));
  } else if (args.operation === "replace") {
    const oldText = text(args, "oldText");
    const existing = decodeText(readWorkspaceFile(context.root, path).bytes);
    const index = existing.indexOf(oldText);
    if (!oldText || index < 0 || existing.indexOf(oldText, index + 1) !== -1) {
      throw new Error("oldText debe aparecer una sola vez en el archivo.");
    }
    next = Buffer.from(existing.slice(0, index) + text(args, "newText") + existing.slice(index + oldText.length));
  } else {
    throw new Error("Operación de edición desconocida.");
  }
  if (next) decodeText(next);
  
  // Security check: ensure write operations are allowed
  const policy = createWorkspacePolicy(context.root);
  if (!isOperationAllowed(policy, path, "write")) {
    throw new Error("Operación de escritura denegada para: " + path);
  }
  
  const entry = replaceFile(context.root, path, hash, next, context.checkpoint);
  return ok({ path: entry.path, sha256: entry.afterHash, before: hash });
}

export function workspaceTools(): Tool[] {
  return [
    {
      name: "read_file", description: "Lee texto UTF-8 y entrega la huella SHA-256 para ediciones seguras.", effect: "read",
      schema: objectSchema({ path: pathSchema, startLine: { type: "integer", minimum: 1 }, lines: { type: "integer", minimum: 1, maximum: 500 } }, ["path"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        const path = text(args, "path");
        const { bytes } = readWorkspaceFile(context.root, path);
        const rows = decodeText(bytes).split(/\r?\n/u);
        const start = integer(args, "startLine", 1, Number.MAX_SAFE_INTEGER);
        const lines = integer(args, "lines", 200, 500);
        const excerpt = rows.slice(start - 1, start - 1 + lines).join("\n");
        return ok({ path, sha256: hashBytes(bytes), totalLines: rows.length, startLine: start,
          truncated: start + lines <= rows.length || excerpt.length > 64_000, text: excerpt.slice(0, 64_000) });
      },
    },
    {
      name: "list_files", description: "Enumera rutas relativas; admite glob sin seguir enlaces.", effect: "read",
      schema: objectSchema({ ...scopeSchema, depth: { type: "integer", minimum: 1, maximum: 32 }, limit: { type: "integer", minimum: 1, maximum: 500 } }),
      async run(args, context) {
        const limit = integer(args, "limit", 200, 500);
        const paths: Array<{ path: string; kind: string }> = [];
        const report = visit(args, context, (path, isDirectory) => {
          if (paths.length === limit) return false;
          paths.push({ path, kind: isDirectory ? "directory" : "file" });
          return true;
        });
        return ok({ ...report, paths });
      },
    },
    {
      name: "search_text", description: "Busca una cadena literal en archivos de texto del workspace.", effect: "read",
      schema: objectSchema({ ...scopeSchema, query: { type: "string", minLength: 1, maxLength: 1000 }, limit: { type: "integer", minimum: 1, maximum: 200 } }, ["query"]),
      async run(args, context) {
        const query = text(args, "query");
        const limit = integer(args, "limit", 100, 200);
        const matches: Array<{ path: string; line: number; text: string }> = [];
        let bytesRemaining = 16 * 1024 * 1024;
        let skipped = 0;
        const report = visit(args, context, (path, isDirectory) => {
          if (isDirectory) return true;
          if (bytesRemaining <= 0 || matches.length >= limit) return false;
          let content: string;
          try {
            const { bytes } = readWorkspaceFile(context.root, path, Math.min(256_000, bytesRemaining));
            bytesRemaining -= bytes.byteLength;
            content = decodeText(bytes);
          } catch {
            skipped++;
            return true;
          }
          for (const [line, row] of content.split(/\r?\n/u).entries()) {
            const index = row.indexOf(query);
            if (index >= 0) {
              if (matches.length === limit) return false;
              matches.push({ path, line: line + 1, text: row.slice(Math.max(0, index - 150), index + 350) });
            }
          }
          return true;
        });
        return ok({ ...report, skipped, matches });
      },
    },
    {
      name: "apply_patch", description: "Crea, edita o borra un archivo con SHA-256 esperada. replace sustituye un único fragmento exacto. Conserva checkpoint.", effect: "write",
      schema: objectSchema({
        path: pathSchema, expectedHash: { type: ["string", "null"] }, operation: { enum: ["write", "replace", "delete"] },
        content: { type: "string" }, oldText: { type: "string" }, newText: { type: "string" },
      }, ["path", "expectedHash", "operation"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        return patchFile(args, context);
      },
    },
    {
      name: "run_command", description: "Ejecuta un programa y argv como proceso del host. cwd fija el directorio inicial, sin aislamiento del SO.", effect: "process",
      schema: objectSchema({
        program: { type: "string", minLength: 1, maxLength: 1024 },
        argv: { type: "array", maxItems: 128, items: { type: "string", maxLength: 8192 } },
        cwd: pathSchema, timeoutMs: { type: "integer", minimum: 1, maximum: 600_000 },
      }, ["program"]),
      run,
    },
    {
      name: "git_status", description: "Muestra estado y rama del repositorio Git del workspace.", effect: "process",
      schema: objectSchema({}),
      run: (args, context) => run(args, context, ["status", "--short", "--branch", "--untracked-files=normal"]),
    },
    {
      name: "git_diff", description: "Muestra diff de trabajo o indexado sin diff externo ni conversores.", effect: "process",
      schema: objectSchema({ staged: { type: "boolean" } }),
      run: (args, context) => run(args, context, ["diff", "--no-ext-diff", "--no-textconv", ...(args.staged === true ? ["--cached"] : []), "--"]),
    },
  ];
}
