import { dlopen, FFIType } from "bun:ffi";
import { join } from "node:path";

export const windowsJobArgument = "--internal-windows-job";

export async function runWindowsJob([cwd, ...argv]: string[]): Promise<number> {
  try {
    if (process.platform !== "win32" || !cwd || !argv[0]) throw new Error("Faltan el directorio o el programa del trabajo Windows.");
    const kernel = dlopen(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "kernel32.dll"), {
      CreateJobObjectW: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.u64 },
      SetInformationJobObject: { args: [FFIType.u64, FFIType.i32, FFIType.ptr, FFIType.u32], returns: FFIType.i32 },
      AssignProcessToJobObject: { args: [FFIType.u64, FFIType.u64], returns: FFIType.i32 },
      OpenProcess: { args: [FFIType.u32, FFIType.i32, FFIType.u32], returns: FFIType.u64 },
      CloseHandle: { args: [FFIType.u64], returns: FFIType.i32 },
      GetLastError: { args: [], returns: FFIType.u32 },
    });
    const win = kernel.symbols;
    const failed = (call: string) => new Error(`${call} falló (Win32 ${win.GetLastError()}).`);
    const job = win.CreateJobObjectW(null, null);
    if (!job) throw failed("CreateJobObjectW");
    let assigned = false;
    try {
      // JOBOBJECT_EXTENDED_LIMIT_INFORMATION has this layout on Windows x64 and ARM64.
      const limits = new Uint8Array(144);
      new DataView(limits.buffer).setUint32(16, 0x2000, true); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
      if (!win.SetInformationJobObject(job, 9, limits, limits.byteLength)) {
        throw failed("SetInformationJobObject");
      }
      const self = win.OpenProcess(0x0101, 0, process.pid); // PROCESS_SET_QUOTA | PROCESS_TERMINATE
      if (!self) throw failed("OpenProcess");
      try {
        if (!win.AssignProcessToJobObject(job, self)) throw failed("AssignProcessToJobObject");
        assigned = true;
      } finally {
        win.CloseHandle(self);
      }
    } finally {
      if (!assigned) win.CloseHandle(job);
      kernel.close();
    }

    // Keep the job's non-inheritable handle until Windows tears down the launcher.
    const onInterrupt = () => {};
    process.on("SIGINT", onInterrupt);
    try {
      const child = Bun.spawn(argv, { cwd, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
      return await child.exited;
    } finally {
      process.removeListener("SIGINT", onInterrupt);
    }
  } catch (error) {
    console.error(`SCode: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (import.meta.main && !Bun.isStandaloneExecutable) process.exitCode = await runWindowsJob(process.argv.slice(2));
