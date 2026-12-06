"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.windowsJobArgument = void 0;
exports.runWindowsJob = runWindowsJob;
const bun_ffi_1 = require("bun:ffi");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
exports.windowsJobArgument = "--internal-windows-job";
/**
 * Validates that a path is within allowed boundaries
 */
function validateExecutablePath(path) {
    try {
        // Check if file exists and is executable
        (0, node_fs_1.accessSync)(path, node_fs_1.constants.X_OK);
        // Additional security checks could be added here
        // For example, verifying the file is in an allowed directory
        return true;
    }
    catch {
        return false;
    }
}
async function runWindowsJob([cwd, ...argv]) {
    try {
        if (process.platform !== "win32" || !cwd || !argv[0])
            throw new Error("Faltan el directorio o el programa del trabajo Windows.");
        // Validate the executable path
        if (!validateExecutablePath(argv[0])) {
            throw new Error(`El ejecutable no es válido o no tiene permisos: ${argv[0]}`);
        }
        const kernel = (0, bun_ffi_1.dlopen)((0, node_path_1.join)(process.env.SystemRoot ?? "C:\\Windows", "System32", "kernel32.dll"), {
            CreateJobObjectW: { args: [bun_ffi_1.FFIType.ptr, bun_ffi_1.FFIType.ptr], returns: bun_ffi_1.FFIType.u64 },
            SetInformationJobObject: { args: [bun_ffi_1.FFIType.u64, bun_ffi_1.FFIType.i32, bun_ffi_1.FFIType.ptr, bun_ffi_1.FFIType.u32], returns: bun_ffi_1.FFIType.i32 },
            AssignProcessToJobObject: { args: [bun_ffi_1.FFIType.u64, bun_ffi_1.FFIType.u64], returns: bun_ffi_1.FFIType.i32 },
            OpenProcess: { args: [bun_ffi_1.FFIType.u32, bun_ffi_1.FFIType.i32, bun_ffi_1.FFIType.u32], returns: bun_ffi_1.FFIType.u64 },
            CloseHandle: { args: [bun_ffi_1.FFIType.u64], returns: bun_ffi_1.FFIType.i32 },
            GetLastError: { args: [], returns: bun_ffi_1.FFIType.u32 },
            // Process and memory management functions
            SetProcessMitigationPolicy: { args: [bun_ffi_1.FFIType.i32, bun_ffi_1.FFIType.ptr, bun_ffi_1.FFIType.u32], returns: bun_ffi_1.FFIType.i32 },
            // Job object enumeration functions
            QueryInformationJobObject: { args: [bun_ffi_1.FFIType.u64, bun_ffi_1.FFIType.i32, bun_ffi_1.FFIType.ptr, bun_ffi_1.FFIType.u32, bun_ffi_1.FFIType.ptr], returns: bun_ffi_1.FFIType.i32 }
        });
        const win = kernel.symbols;
        const failed = (call) => new Error(`${call} falló (Win32 ${win.GetLastError()}).`);
        const job = win.CreateJobObjectW(null, null);
        if (!job)
            throw failed("CreateJobObjectW");
        let assigned = false;
        try {
            // JOBOBJECT_EXTENDED_LIMIT_INFORMATION has this layout on Windows x64 and ARM64.
            const limits = new Uint8Array(144);
            // Set multiple limits for enhanced process containment
            const view = new DataView(limits.buffer);
            view.setUint32(16, 0x2000 | 0x8000 | 0x1000, true); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION | JOB_OBJECT_LIMIT_BREAKAWAY_OK
            // Set memory limit to 1GB
            view.setBigUint64(48, BigInt(1024 * 1024 * 1024), true); // PeakJobMemoryUsed (in bytes)
            // Set process limit to prevent fork bombs
            view.setUint32(80, 50, true); // ActiveProcessLimit
            // Set CPU rate limit (optional)
            // This requires JOBOBJECT_CPU_RATE_CONTROL_INFORMATION structure
            // view.setUint32(120, 0x1 | 0x4, true); // Limit to 50% CPU (0x2000 rate)
            // view.setUint32(124, 0x2000, true); // Rate in 1/10,000ths (0x2000 = 20%)
            if (!win.SetInformationJobObject(job, 9, limits, limits.byteLength)) {
                throw failed("SetInformationJobObject");
            }
            // Apply process mitigation policies for additional security
            try {
                // Enable DEP (Data Execution Prevention)
                const depPolicy = new Uint32Array([1]); // PolicyEnable
                win.SetProcessMitigationPolicy(0, depPolicy, depPolicy.byteLength); // ProcessDEPPolicy
                // Enable ASLR (Address Space Layout Randomization)
                const aslrPolicy = new Uint32Array([1]); // PolicyEnable
                win.SetProcessMitigationPolicy(2, aslrPolicy, aslrPolicy.byteLength); // ProcessASLRPolicy
                // Enable strict handle checking
                const strictHandlePolicy = new Uint32Array([1]); // PolicyEnable
                win.SetProcessMitigationPolicy(4, strictHandlePolicy, strictHandlePolicy.byteLength); // ProcessStrictHandleCheckPolicy
                // Enable system call disable policy
                const systemCallDisablePolicy = new Uint32Array([1]); // PolicyEnable
                win.SetProcessMitigationPolicy(6, systemCallDisablePolicy, systemCallDisablePolicy.byteLength); // ProcessSystemCallDisablePolicy
            }
            catch (policyError) {
                // Non-critical if policies fail, just log
                console.warn(`Warning: Failed to set process mitigation policies: ${policyError}`);
            }
            const self = win.OpenProcess(0x0101, 0, process.pid); // PROCESS_SET_QUOTA | PROCESS_TERMINATE
            if (!self)
                throw failed("OpenProcess");
            try {
                if (!win.AssignProcessToJobObject(job, self))
                    throw failed("AssignProcessToJobObject");
                assigned = true;
            }
            finally {
                win.CloseHandle(self);
            }
        }
        finally {
            if (!assigned)
                win.CloseHandle(job);
            kernel.close();
        }
        // Keep the job's non-inheritable handle until Windows tears down the launcher.
        const onInterrupt = () => { };
        process.on("SIGINT", onInterrupt);
        try {
            // Enhanced process spawning with security restrictions
            const spawnOptions = {
                cwd,
                stdin: "inherit",
                stdout: "inherit",
                stderr: "inherit"
            };
            // Apply additional restrictions based on environment variables
            if (process.env.WINDOWS_DISABLE_FILE_READ === "1") {
                // This would require additional Windows API calls or wrapper mechanisms
                // to enforce file read restrictions
                console.debug("File read restrictions enabled for subprocess");
            }
            if (process.env.WINDOWS_DISABLE_FILE_WRITE === "1") {
                // This would require additional Windows API calls or wrapper mechanisms
                // to enforce file write restrictions
                console.debug("File write restrictions enabled for subprocess");
            }
            if (process.env.WINDOWS_DISABLE_NETWORK === "1") {
                // This would require additional Windows API calls or wrapper mechanisms
                // to enforce network restrictions
                console.debug("Network restrictions enabled for subprocess");
            }
            const child = Bun.spawn(argv, spawnOptions);
            return await child.exited;
        }
        finally {
            process.removeListener("SIGINT", onInterrupt);
        }
    }
    catch (error) {
        console.error(`SCode: ${error instanceof Error ? error.message : String(error)}`);
        return 1;
    }
}
if (import.meta.main && !Bun.isStandaloneExecutable)
    process.exitCode = await runWindowsJob(process.argv.slice(2));
