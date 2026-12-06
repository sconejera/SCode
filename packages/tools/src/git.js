"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gitTools = gitTools;
const process_ts_1 = require("../../platform/src/process.ts");
const filesystem_ts_1 = require("./filesystem.ts");
const security_ts_1 = require("./security.ts");
const node_fs_1 = require("node:fs");
/**
 * Git tools implementation with comprehensive Git operations support
 */
// Helper function to validate Git arguments
function text(args, key, fallback) {
    const value = args[key] ?? fallback;
    if (typeof value !== "string")
        throw new Error(`Argumento de texto no válido: ${key}`);
    return value;
}
function integer(args, key, fallback, max) {
    const value = args[key] ?? fallback;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > max) {
        throw new Error(`Argumento numérico fuera de límite: ${key}`);
    }
    return value;
}
function booleanArg(args, key, fallback = false) {
    const value = args[key];
    if (value === undefined)
        return fallback;
    if (typeof value !== "boolean")
        throw new Error(`Argumento booleano no válido: ${key}`);
    return value;
}
// Schema helper function
function objectSchema(properties, required = []) {
    return { type: "object", properties, required, additionalProperties: false };
}
const pathSchema = { type: "string", minLength: 1, maxLength: 1024 };
/**
 * Execute a Git command with proper security and environment setup
 */
async function runGitCommand(args, context, gitArgs) {
    const cwd = (0, filesystem_ts_1.workspacePath)(context.root, text(args, "cwd", "."));
    // Verify working directory exists
    if (!(0, node_fs_1.lstatSync)(cwd).isDirectory()) {
        throw new Error("Directorio de trabajo debe ser un directorio válido.");
    }
    // Security check
    const policy = (0, security_ts_1.createWorkspacePolicy)(context.root);
    if (!(0, security_ts_1.isOperationAllowed)("execute", cwd, policy)) {
        throw new Error("Ejecución denegada en: " + cwd);
    }
    // Set up Git environment variables for security
    const env = {
        GIT_OPTIONAL_LOCKS: "0",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CEILING_DIRECTORIES: cwd,
        GIT_TERMINAL_PROMPT: "0",
        GIT_PAGER: "",
        HOME: "/tmp"
    };
    // Execute the Git command
    const result = await (0, process_ts_1.runPiped)({
        argv: ["git", "-c", "core.fsmonitor=false", ...gitArgs],
        cwd,
        env,
        signal: context.signal,
        maxOutputBytes: 1024 * 1024, // 1MB limit
        timeoutMs: integer(args, "timeoutMs", 30000, 300000) // 30s default, max 5min
    });
    return {
        ok: result.exitCode === 0 && result.stopReason === null && result.outputDrained,
        output: {
            exitCode: result.exitCode,
            stdout: result.stdout,
            stderr: result.stderr,
            stopReason: result.stopReason
        }
    };
}
/**
 * Parse Git status output into structured data
 */
function parseGitStatus(output) {
    const lines = output.trim().split('\n');
    const status = {
        branch: "",
        ahead: 0,
        behind: 0,
        untracked: [],
        modified: [],
        added: [],
        deleted: [],
        renamed: [],
        copied: []
    };
    for (const line of lines) {
        if (line.startsWith("##")) {
            // Branch information
            const branchInfo = line.substring(3);
            const branchMatch = branchInfo.match(/^(\S+?)(?:\.\.\.(\S+?))?(?: \[(?:ahead (\d+))?(?:, )?(?:behind (\d+))?\])?$/);
            if (branchMatch) {
                status.branch = branchMatch[1] || "";
                if (branchMatch[3])
                    status.ahead = parseInt(branchMatch[3], 10);
                if (branchMatch[4])
                    status.behind = parseInt(branchMatch[4], 10);
            }
        }
        else if (line.length >= 4) {
            const statusCode = line.substring(0, 2);
            const filePath = line.substring(3);
            switch (statusCode.charAt(0)) {
                case '?':
                    status.untracked.push(filePath);
                    break;
                case 'M':
                    status.modified.push(filePath);
                    break;
                case 'A':
                    status.added.push(filePath);
                    break;
                case 'D':
                    status.deleted.push(filePath);
                    break;
                case 'R':
                    status.renamed.push(filePath);
                    break;
                case 'C':
                    status.copied.push(filePath);
                    break;
            }
            switch (statusCode.charAt(1)) {
                case 'M':
                    if (!status.modified.includes(filePath)) {
                        status.modified.push(filePath);
                    }
                    break;
                case 'D':
                    if (!status.deleted.includes(filePath)) {
                        status.deleted.push(filePath);
                    }
                    break;
            }
        }
    }
    return status;
}
/**
 * Parse Git log output into structured data
 */
function parseGitLog(output) {
    if (!output.trim())
        return [];
    const commits = [];
    const entries = output.split('\0\0');
    for (const entry of entries) {
        if (!entry.trim())
            continue;
        const lines = entry.split('\0');
        const commit = {};
        for (const line of lines) {
            if (!line.includes(':'))
                continue;
            const colonIndex = line.indexOf(':');
            const key = line.substring(0, colonIndex);
            const value = line.substring(colonIndex + 1);
            commit[key] = value;
        }
        if (Object.keys(commit).length > 0) {
            commits.push(commit);
        }
    }
    return commits;
}
/**
 * Git status tool - shows repository status
 */
async function gitStatus(args, context) {
    const result = await runGitCommand(args, context, [
        "status", "--porcelain=v2", "--branch", "--untracked-files=all"
    ]);
    if (result.ok && typeof result.output === "object" && result.output !== null) {
        const output = result.output;
        if (typeof output.stdout === "string") {
            return {
                ok: true,
                output: parseGitStatus(output.stdout)
            };
        }
    }
    return result;
}
/**
 * Git diff tool - shows differences
 */
async function gitDiff(args, context) {
    const staged = booleanArg(args, "staged", false);
    const filePath = args.filePath ? text(args, "filePath") : null;
    const gitArgs = ["diff", "--no-ext-diff", "--no-textconv"];
    if (staged)
        gitArgs.push("--cached");
    if (filePath)
        gitArgs.push("--", filePath);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git commit tool - commits changes
 */
async function gitCommit(args, context) {
    const message = text(args, "message");
    const allowEmpty = booleanArg(args, "allowEmpty", false);
    // Validate commit message
    if (!message.trim()) {
        throw new Error("Mensaje de commit requerido");
    }
    const gitArgs = ["commit", "-m", message];
    if (allowEmpty)
        gitArgs.push("--allow-empty");
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git push tool - pushes changes to remote
 */
async function gitPush(args, context) {
    const remote = args.remote ? text(args, "remote") : "origin";
    const branch = args.branch ? text(args, "branch") : null;
    const setUpstream = booleanArg(args, "setUpstream", false);
    const force = booleanArg(args, "force", false);
    const gitArgs = ["push"];
    if (setUpstream)
        gitArgs.push("-u");
    if (force)
        gitArgs.push("--force");
    gitArgs.push(remote);
    if (branch)
        gitArgs.push(branch);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git pull tool - pulls changes from remote
 */
async function gitPull(args, context) {
    const remote = args.remote ? text(args, "remote") : "origin";
    const branch = args.branch ? text(args, "branch") : null;
    const rebase = booleanArg(args, "rebase", false);
    const gitArgs = ["pull"];
    if (rebase)
        gitArgs.push("--rebase");
    gitArgs.push(remote);
    if (branch)
        gitArgs.push(branch);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git checkout tool - switches branches or restores files
 */
async function gitCheckout(args, context) {
    const branch = args.branch ? text(args, "branch") : null;
    const filePath = args.filePath ? text(args, "filePath") : null;
    const createBranch = booleanArg(args, "create", false);
    if (!branch && !filePath) {
        throw new Error("Debe especificar una rama o archivo para checkout");
    }
    const gitArgs = ["checkout"];
    if (createBranch && branch)
        gitArgs.push("-b");
    if (branch)
        gitArgs.push(branch);
    if (filePath)
        gitArgs.push("--", filePath);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git log tool - shows commit history
 */
async function gitLog(args, context) {
    const limit = integer(args, "limit", 10, 100);
    const format = args.format ? text(args, "format") : "fuller";
    const branch = args.branch ? text(args, "branch") : null;
    const author = args.author ? text(args, "author") : null;
    const since = args.since ? text(args, "since") : null;
    const path = args.path ? text(args, "path") : null;
    const gitArgs = [
        "log",
        `--max-count=${limit}`,
        `--format=${format}`
    ];
    if (author)
        gitArgs.push(`--author=${author}`);
    if (since)
        gitArgs.push(`--since=${since}`);
    if (branch)
        gitArgs.push(branch);
    if (path)
        gitArgs.push("--", path);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git branch tool - list, create, or delete branches
 */
async function gitBranch(args, context) {
    const list = booleanArg(args, "list", true);
    const create = args.create ? text(args, "create") : null;
    const deleteBranch = args.delete ? text(args, "delete") : null;
    const move = args.move ? text(args, "move") : null;
    const force = booleanArg(args, "force", false);
    const gitArgs = ["branch"];
    if (create) {
        gitArgs.push(create);
    }
    else if (deleteBranch) {
        gitArgs.push(force ? "-D" : "-d", deleteBranch);
    }
    else if (move) {
        gitArgs.push(force ? "-M" : "-m", move);
    }
    else if (list) {
        // Just list branches
        gitArgs.push("-v"); // verbose output
    }
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git merge tool - merge branches
 */
async function gitMerge(args, context) {
    const branch = args.branch ? text(args, "branch") : null;
    const noCommit = booleanArg(args, "noCommit", false);
    const squash = booleanArg(args, "squash", false);
    const noFastForward = booleanArg(args, "noFastForward", false);
    if (!branch) {
        throw new Error("Debe especificar una rama para merge");
    }
    const gitArgs = ["merge"];
    if (noCommit)
        gitArgs.push("--no-commit");
    if (squash)
        gitArgs.push("--squash");
    if (noFastForward)
        gitArgs.push("--no-ff");
    gitArgs.push(branch);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git add tool - add file contents to index
 */
async function gitAdd(args, context) {
    const filePath = args.filePath ? text(args, "filePath") : ".";
    const all = booleanArg(args, "all", false);
    const gitArgs = ["add"];
    if (all) {
        gitArgs.push("--all");
    }
    else {
        gitArgs.push("--", filePath);
    }
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git reset tool - reset current HEAD to specified state
 */
async function gitReset(args, context) {
    const mode = args.mode ? text(args, "mode") : "mixed"; // soft, mixed, hard
    const commit = args.commit ? text(args, "commit") : "HEAD";
    const filePath = args.filePath ? text(args, "filePath") : null;
    const gitArgs = ["reset"];
    switch (mode) {
        case "soft":
            gitArgs.push("--soft");
            break;
        case "hard":
            gitArgs.push("--hard");
            break;
        case "mixed":
            gitArgs.push("--mixed");
            break;
        default:
            throw new Error("Modo no válido. Use: soft, mixed, o hard");
    }
    gitArgs.push(commit);
    if (filePath)
        gitArgs.push("--", filePath);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git remote tool - manage remote repositories
 */
async function gitRemote(args, context) {
    const action = args.action ? text(args, "action") : "list"; // list, add, remove
    const name = args.name ? text(args, "name") : null;
    const url = args.url ? text(args, "url") : null;
    const gitArgs = ["remote"];
    switch (action) {
        case "list":
            gitArgs.push("-v");
            break;
        case "add":
            if (!name || !url) {
                throw new Error("Nombre y URL requeridos para agregar remoto");
            }
            gitArgs.push("add", name, url);
            break;
        case "remove":
            if (!name) {
                throw new Error("Nombre requerido para remover remoto");
            }
            gitArgs.push("remove", name);
            break;
        default:
            throw new Error("Acción no válida. Use: list, add, o remove");
    }
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git stash tool - stash changes
 */
async function gitStash(args, context) {
    const action = args.action ? text(args, "action") : "save"; // save, pop, list, drop
    const message = args.message ? text(args, "message") : null;
    const stashRef = args.stashRef ? text(args, "stashRef") : null;
    const gitArgs = ["stash", action];
    if (action === "save" && message) {
        gitArgs.push(message);
    }
    else if ((action === "pop" || action === "drop") && stashRef) {
        gitArgs.push(stashRef);
    }
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git fetch tool - download objects and refs from remote
 */
async function gitFetch(args, context) {
    const remote = args.remote ? text(args, "remote") : null;
    const prune = booleanArg(args, "prune", false);
    const all = booleanArg(args, "all", false);
    const gitArgs = ["fetch"];
    if (prune)
        gitArgs.push("--prune");
    if (all)
        gitArgs.push("--all");
    if (remote && !all)
        gitArgs.push(remote);
    return await runGitCommand(args, context, gitArgs);
}
/**
 * Git tag tool - create, list, or delete tags
 */
async function gitTag(args, context) {
    const list = booleanArg(args, "list", true);
    const create = args.create ? text(args, "create") : null;
    const deleteTag = args.delete ? text(args, "delete") : null;
    const message = args.message ? text(args, "message") : null;
    const annotated = booleanArg(args, "annotated", false);
    const gitArgs = ["tag"];
    if (create) {
        if (annotated || message) {
            gitArgs.push("-a");
            if (message)
                gitArgs.push("-m", message);
        }
        gitArgs.push(create);
    }
    else if (deleteTag) {
        gitArgs.push("-d", deleteTag);
    }
    else if (list) {
        // Just list tags
    }
    else {
        gitArgs.push("-l"); // list if not specified
    }
    return await runGitCommand(args, context, gitArgs);
}
// Schema definitions
const gitStatusSchema = objectSchema({});
const gitDiffSchema = objectSchema({
    staged: { type: "boolean" },
    filePath: pathSchema
});
const gitCommitSchema = objectSchema({
    message: { type: "string", minLength: 1 },
    allowEmpty: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
}, ["message"]);
const gitPushSchema = objectSchema({
    remote: { type: "string" },
    branch: { type: "string" },
    setUpstream: { type: "boolean" },
    force: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitPullSchema = objectSchema({
    remote: { type: "string" },
    branch: { type: "string" },
    rebase: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitCheckoutSchema = objectSchema({
    branch: { type: "string" },
    filePath: pathSchema,
    create: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitLogSchema = objectSchema({
    limit: { type: "integer", minimum: 1, maximum: 100 },
    format: { type: "string" },
    branch: { type: "string" },
    author: { type: "string" },
    since: { type: "string" },
    path: pathSchema,
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitBranchSchema = objectSchema({
    list: { type: "boolean" },
    create: { type: "string" },
    delete: { type: "string" },
    move: { type: "string" },
    force: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitMergeSchema = objectSchema({
    branch: { type: "string" },
    noCommit: { type: "boolean" },
    squash: { type: "boolean" },
    noFastForward: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
}, ["branch"]);
const gitAddSchema = objectSchema({
    filePath: pathSchema,
    all: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitResetSchema = objectSchema({
    mode: { type: "string", enum: ["soft", "mixed", "hard"] },
    commit: { type: "string" },
    filePath: pathSchema,
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitRemoteSchema = objectSchema({
    action: { type: "string", enum: ["list", "add", "remove"] },
    name: { type: "string" },
    url: { type: "string" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitStashSchema = objectSchema({
    action: { type: "string", enum: ["save", "pop", "list", "drop"] },
    message: { type: "string" },
    stashRef: { type: "string" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitFetchSchema = objectSchema({
    remote: { type: "string" },
    prune: { type: "boolean" },
    all: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
const gitTagSchema = objectSchema({
    list: { type: "boolean" },
    create: { type: "string" },
    delete: { type: "string" },
    message: { type: "string" },
    annotated: { type: "boolean" },
    cwd: pathSchema,
    timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
});
/**
 * Export Git tools for registration in the ToolRegistry
 */
function gitTools() {
    return [
        {
            name: "git_status",
            description: "Muestra el estado detallado del repositorio Git, incluyendo ramas, cambios y seguimiento.",
            effect: "process",
            schema: gitStatusSchema,
            run: gitStatus
        },
        {
            name: "git_diff",
            description: "Muestra diferencias entre el árbol de trabajo y el índice o entre revisiones.",
            effect: "process",
            schema: gitDiffSchema,
            run: gitDiff
        },
        {
            name: "git_commit",
            description: "Registra cambios en el repositorio con un mensaje de commit.",
            effect: "process",
            schema: gitCommitSchema,
            run: gitCommit
        },
        {
            name: "git_push",
            description: "Actualiza referencias remotas junto con objetos asociados.",
            effect: "process",
            schema: gitPushSchema,
            run: gitPush
        },
        {
            name: "git_pull",
            description: "Incorpora cambios de un repositorio remoto.",
            effect: "process",
            schema: gitPullSchema,
            run: gitPull
        },
        {
            name: "git_checkout",
            description: "Cambia ramas o restaura archivos del árbol de trabajo.",
            effect: "process",
            schema: gitCheckoutSchema,
            run: gitCheckout
        },
        {
            name: "git_log",
            description: "Muestra historial de commits con filtros y formatos personalizados.",
            effect: "process",
            schema: gitLogSchema,
            run: gitLog
        },
        {
            name: "git_branch",
            description: "Lista, crea o elimina ramas del repositorio.",
            effect: "process",
            schema: gitBranchSchema,
            run: gitBranch
        },
        {
            name: "git_merge",
            description: "Une una o más historiales de desarrollo juntos.",
            effect: "process",
            schema: gitMergeSchema,
            run: gitMerge
        },
        {
            name: "git_add",
            description: "Agrega contenido de archivos al índice para el próximo commit.",
            effect: "process",
            schema: gitAddSchema,
            run: gitAdd
        },
        {
            name: "git_reset",
            description: "Restablece el HEAD actual a un estado específico.",
            effect: "process",
            schema: gitResetSchema,
            run: gitReset
        },
        {
            name: "git_remote",
            description: "Administra conjuntos de repositorios rastreados.",
            effect: "process",
            schema: gitRemoteSchema,
            run: gitRemote
        },
        {
            name: "git_stash",
            description: "Guarda temporalmente cambios sin hacer commit.",
            effect: "process",
            schema: gitStashSchema,
            run: gitStash
        },
        {
            name: "git_fetch",
            description: "Descarga objetos y referencias de otro repositorio.",
            effect: "process",
            schema: gitFetchSchema,
            run: gitFetch
        },
        {
            name: "git_tag",
            description: "Crea, lista o elimina etiquetas de objetos.",
            effect: "process",
            schema: gitTagSchema,
            run: gitTag
        }
    ];
}
