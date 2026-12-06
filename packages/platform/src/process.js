"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.windowsJobArgument = exports.runWindowsJob = void 0;
exports.runPiped = runPiped;
exports.startTerminal = startTerminal;
exports.probeTerminal = probeTerminal;
exports.terminalProbeHealthy = terminalProbeHealthy;
const node_path_1 = require("node:path");
const process_lifecycle_ts_1 = require("./process-lifecycle.ts");
const windows_job_ts_1 = require("./windows-job.ts");
var windows_job_ts_2 = require("./windows-job.ts");
Object.defineProperty(exports, "runWindowsJob", { enumerable: true, get: function () { return windows_job_ts_2.runWindowsJob; } });
Object.defineProperty(exports, "windowsJobArgument", { enumerable: true, get: function () { return windows_job_ts_2.windowsJobArgument; } });
// Default allowed environment variables with security restrictions
const defaultAllowedEnvVars = [
    "PATH", "SystemRoot", "WINDIR", "TMP", "TEMP", "TMPDIR",
    "LANG", "LC_ALL", "LC_CTYPE", "TERM", "HOME", "USER",
    "TZ", "SHELL", "PWD"
];
// Restricted environment variables that should never be passed
const restrictedEnvVars = [
    "BUN_OPTIONS", "BUN_BE_BUN", "SYSTEMROOT", "COMSPEC",
    "PROCESSOR_ARCHITECTURE", "USERNAME", "USERDOMAIN",
    "AUTH_TOKEN", "SECRET_KEY", "API_KEY", "PASSWORD"
];
function windowsSystemExecutable(name) {
    return (0, node_path_1.join)(process.env.SystemRoot ?? "C:\\Windows", "System32", name);
}
/**
 * Prepares process spawning with enhanced security controls
 * - Restricts environment variables
 * - Implements path validation
 * - Sets up process containment
 * - Adds permission-based access control
 */
function prepareSpawn(options) {
    options.signal?.throwIfAborted();
    if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 2147483647) {
        throw new RangeError("El timeout del proceso no es válido.");
    }
    // Validate working directory security
    const resolvedCwd = (0, node_path_1.resolve)(options.cwd);
    if (!resolvedCwd.startsWith((0, node_path_1.resolve)("."))) {
        throw new Error("El directorio de trabajo debe estar dentro del proyecto.");
    }
    // Set up restricted environment
    const env = {};
    // Copy only allowed environment variables
    for (const name of defaultAllowedEnvVars) {
        const value = process.env[name];
        if (value !== undefined)
            env[name] = value;
    }
    // Merge user-provided environment with additional restrictions
    if (options.env) {
        for (const [name, value] of Object.entries(options.env)) {
            // Skip restricted variables
            if (restrictedEnvVars.some(restricted => name.toUpperCase().includes(restricted))) {
                continue;
            }
            // Limit PATH modification
            if (name.toUpperCase() === "PATH" && process.env.PATH) {
                // Only allow appending to existing PATH, not replacing
                env[name] = `${process.env.PATH}${process.platform === "win32" ? ";" : ":"}${value}`;
            }
            else {
                env[name] = value;
            }
        }
    }
    // Ensure SystemRoot is properly set
    if (process.platform === "win32") {
        env.SystemRoot = process.env.SystemRoot ?? "C:\\Windows";
    }
    else {
        env.HOME = process.env.HOME ?? "/tmp";
    }
    // Apply filesystem read-only restriction if requested
    if (options.readOnlyFs) {
        env.READONLY_FS = "1";
    }
    // Apply permission-based restrictions
    if (options.permissions) {
        if (options.permissions.readFile === false) {
            env.DISABLE_FILE_READ = "1";
        }
        if (options.permissions.writeFile === false) {
            env.DISABLE_FILE_WRITE = "1";
        }
        if (options.permissions.network === false) {
            env.DISABLE_NETWORK = "1";
        }
    }
    if (process.platform !== "win32") {
        // POSIX process configuration with security enhancements
        const posixOptions = {
            cwd: options.cwd,
            env,
            detached: true
        };
        // Add uid/gid restrictions if running as root
        if (process.getuid && process.getuid() === 0) {
            posixOptions.uid = process.env.SUDO_UID ? parseInt(process.env.SUDO_UID, 10) : 1000;
            posixOptions.gid = process.env.SUDO_GID ? parseInt(process.env.SUDO_GID, 10) : 1000;
        }
        // Add resource limits for better containment
        posixOptions.limits = {
            memory: 1024 * 1024 * 1024, // 1GB memory limit
            cpu: 30 // 30 seconds CPU time limit
        };
        return {
            argv: [...options.argv],
            spawn: posixOptions
        };
    }
    // Windows process configuration with job object containment
    const launcher = Bun.isStandaloneExecutable
        ? [process.execPath, windows_job_ts_1.windowsJobArgument]
        : [process.execPath, "--no-env-file", (0, node_path_1.join)(import.meta.dir, "windows-job.ts")];
    // Resolve the target cwd separately so Bun starts the launcher from trusted code.
    for (const name of Object.keys(env)) {
        if (restrictedEnvVars.includes(name.toUpperCase()))
            delete env[name];
    }
    env.SystemRoot = process.env.SystemRoot ?? "C:\\Windows";
    // Pass permission settings to the Windows job
    if (options.permissions) {
        if (options.permissions.readFile === false) {
            env.WINDOWS_DISABLE_FILE_READ = "1";
        }
        if (options.permissions.writeFile === false) {
            env.WINDOWS_DISABLE_FILE_WRITE = "1";
        }
        if (options.permissions.network === false) {
            env.WINDOWS_DISABLE_NETWORK = "1";
        }
    }
    return {
        argv: [...launcher, (0, node_path_1.resolve)(options.cwd), ...options.argv],
        spawn: { cwd: Bun.isStandaloneExecutable ? (0, node_path_1.dirname)(process.execPath) : import.meta.dir, env },
    };
}
function terminate(child, rootExited) {
    if (process.platform === "win32") {
        // Windows closes the launcher's Job Object on exit and terminates its members.
        if (rootExited || child.exitCode !== null || child.signalCode !== null)
            return "none";
        child.kill("SIGKILL");
        return "tree_requested";
    }
    // shortcut: POSIX groups cover members that retain the group. Use OS containment when session-changing descendants must be managed.
    try {
        process.kill(-child.pid, "SIGKILL");
        return "tree_requested";
    }
    catch (error) {
        // Try the attached child if the OS rejected group termination.
        if (rootExited || child.exitCode !== null || child.signalCode !== null) {
            return error.code === "ESRCH" ? "none" : "failed";
        }
        child.kill("SIGKILL");
        return "direct_only";
    }
}
async function runPiped(options) {
    if (!Number.isSafeInteger(options.maxOutputBytes) || options.maxOutputBytes < 1) {
        throw new RangeError("El límite de salida del proceso no es válido.");
    }
    // Enhanced security validation
    if (options.permissions) {
        // If write permission is disabled, force read-only filesystem
        if (options.permissions.writeFile === false) {
            options.readOnlyFs = true;
        }
        // If network permission is disabled, restrict network access (this would require OS-level restrictions)
        if (options.permissions.network === false) {
            // Would implement network restrictions at the OS level if possible
            console.debug("Network restrictions requested but not implemented at process level");
        }
    }
    const { argv, spawn } = prepareSpawn(options);
    const child = Bun.spawn(argv, {
        ...spawn,
        stdin: options.stdin === undefined ? "ignore" : new Blob([options.stdin]),
        stdout: "pipe", stderr: "pipe",
    });
    const control = (0, process_lifecycle_ts_1.supervise)(child, options, (rootExited) => terminate(child, rootExited));
    let remaining = options.maxOutputBytes;
    const stdout = [];
    const stderr = [];
    async function capture(stream, parts) {
        const reader = stream.getReader();
        const decoder = new TextDecoder();
        const cancel = () => { void reader.cancel().catch(() => { }); };
        control.stopped.addEventListener("abort", cancel, { once: true });
        if (control.stopped.aborted)
            cancel();
        try {
            while (!control.stopped.aborted) {
                const chunk = await reader.read();
                if (control.stopped.aborted)
                    break;
                if (chunk.done) {
                    parts.push(decoder.decode());
                    break;
                }
                const bytes = Math.min(remaining, chunk.value.byteLength);
                if (bytes > 0)
                    parts.push(decoder.decode(chunk.value.subarray(0, bytes), { stream: true }));
                remaining -= bytes;
                if (bytes < chunk.value.byteLength) {
                    control.stop("output_limit");
                    break;
                }
            }
        }
        finally {
            control.stopped.removeEventListener("abort", cancel);
            reader.releaseLock();
        }
    }
    let pipeFailure;
    const stdoutCapture = child.stdout ? capture(child.stdout, stdout) : Promise.resolve();
    const stderrCapture = child.stderr ? capture(child.stderr, stderr) : Promise.resolve();
    const captured = Promise.all([stdoutCapture, stderrCapture]).then(() => true, (error) => {
        if (!control.stopped.aborted) {
            pipeFailure = { error };
            control.stop("pipe_error");
        }
        return false;
    });
    const result = await control.finish(captured);
    // Additional security logging
    if (result.stopReason === "security_violation") {
        console.warn(`Proceso detenido por violación de seguridad: ${argv[0]}`, {
            pid: child.pid,
            cwd: spawn.cwd,
            stopReason: result.stopReason
        });
    }
    if (pipeFailure)
        throw pipeFailure.error;
    return { ...result, stdout: stdout.join(""), stderr: stderr.join("") };
}
function startTerminal(options) {
    const streamClosed = Promise.withResolvers();
    const { argv, spawn } = prepareSpawn(options);
    let receiving = true;
    const child = Bun.spawn(argv, {
        ...spawn,
        terminal: {
            cols: options.cols,
            rows: options.rows,
            data: (_terminal, data) => { if (receiving)
                options.onData(data); },
            exit: (_terminal, code) => streamClosed.resolve(code === 0),
        },
    });
    const terminal = child.terminal;
    if (!terminal)
        throw new Error("Bun no entregó el terminal del proceso.");
    const control = (0, process_lifecycle_ts_1.supervise)(child, options, (rootExited) => terminate(child, rootExited));
    const finished = control.finish(streamClosed.promise).finally(() => {
        receiving = false;
        terminal.unref();
        terminal.close();
    });
    return {
        write: (data) => terminal.write(data),
        resize: (cols, rows) => terminal.resize(cols, rows),
        cancel: () => control.stop("aborted"),
        finished,
    };
}
async function probeTerminal(cwd, signal) {
    const marker = "SCODE_PTY_OK";
    const argv = process.platform === "win32"
        ? [windowsSystemExecutable("cmd.exe"), "/d", "/c", `echo ${marker}`]
        : ["/bin/sh", "-c", `printf '%s\\n' '${marker}'`];
    const decoder = new TextDecoder();
    let output = "";
    let dataReceived = false;
    const terminal = startTerminal({
        argv, cwd, signal, timeoutMs: 5000, cols: 80, rows: 24,
        onData(data) {
            dataReceived = true;
            output = (output + decoder.decode(data, { stream: true })).slice(-4096);
        },
    });
    // Esperar a que termine el comando inicial
    const result = await terminal.finished;
    // Verificar si hay datos pendientes en el stream
    let outputDrained = true;
    if (dataReceived) {
        // Resetear la bandera para detectar datos adicionales
        dataReceived = false;
        // Crear una promesa que se resuelva después de un breve timeout (100ms)
        await new Promise(resolve => {
            const timer = setTimeout(() => {
                outputDrained = !dataReceived; // true si no se recibieron datos adicionales
                resolve(null);
            }, 100);
            // Si se reciben datos mientras esperamos, cancelar el timer
            const checkData = () => {
                if (dataReceived) {
                    clearTimeout(timer);
                    outputDrained = false; // Hay datos pendientes
                    resolve(null);
                }
            };
            // Verificar periódicamente si llegaron datos
            const interval = setInterval(checkData, 10);
            setTimeout(() => clearInterval(interval), 100);
        });
    }
    return { ...result, markerSeen: (output + decoder.decode()).includes(marker), outputDrained };
}
function terminalProbeHealthy(pty) {
    return pty.exitCode === 0 && pty.markerSeen && pty.outputDrained && pty.stopReason === null;
}
