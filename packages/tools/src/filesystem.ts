import {
  closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, openSync,
  readSync, realpathSync, renameSync, unlinkSync, writeFileSync, fchmodSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { ToolContext } from "../../core/src/contracts.ts";

export type CheckpointEntry = Parameters<ToolContext["checkpoint"]>[0];
const maxFileBytes = 1024 * 1024;

export function hashBytes(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

export function workspacePath(root: string, path: string, missingLeaf = false): string {
  const base = resolve(root);
  if (relative(base, realpathSync.native(base)) !== "" || !lstatSync(base).isDirectory()) {
    throw new Error("La raíz del workspace cambió.");
  }
  if (!path || isAbsolute(path) || /^[A-Za-z]:|^\\|[\x00-\x1f]/u.test(path)) {
    throw new Error("Se requiere una ruta relativa al workspace.");
  }
  const normalized = process.platform === "win32" ? path.replaceAll("\\", "/") : path;
  const parts = normalized.split("/").filter((part) => part !== ".");
  let current = base;
  for (const [index, part] of parts.entries()) {
    if (!part || part === ".." || part.toLowerCase() === ".git"
      || (process.platform === "win32" && (/[<>:"|?*]|[ .]$/u.test(part)
        || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part)))) {
      throw new Error("Ruta fuera del alcance o no válida.");
    }
    current = join(current, part);
    const info = lstatSync(current, { throwIfNoEntry: false });
    const last = index === parts.length - 1;
    if (!info && missingLeaf && last) return current;
    if (!info || info.isSymbolicLink() || (!last && !info.isDirectory())
      || (last && !info.isDirectory() && !info.isFile())
      || (last && info.isFile() && info.nlink > 1)
      || relative(current, realpathSync.native(current)) !== "") {
      throw new Error("Ruta inexistente, enlazada o fuera del alcance.");
    }
  }
  return current;
}

export function portablePath(root: string, path: string): string {
  return relative(resolve(root), path).split(sep).join("/") || ".";
}

export function readWorkspaceFile(root: string, path: string, maxBytes = maxFileBytes): { bytes: Buffer; mode: number } {
  const target = workspacePath(root, path);
  const fd = openSync(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = fstatSync(fd);
    const current = lstatSync(workspacePath(root, path));
    if (!opened.isFile() || opened.nlink > 1 || opened.dev !== current.dev || opened.ino !== current.ino) {
      throw new Error("El archivo cambió al abrirlo.");
    }
    if (opened.size > maxBytes) throw new Error("El archivo supera el límite de lectura.");
    const data = Buffer.alloc(opened.size + 1);
    let offset = 0;
    while (offset < data.byteLength) {
      const count = readSync(fd, data, offset, data.byteLength - offset, null);
      if (!count) break;
      offset += count;
    }
    const end = fstatSync(fd);
    if (offset !== opened.size || end.mtimeMs !== opened.mtimeMs || end.ctimeMs !== opened.ctimeMs) {
      throw new Error("El archivo cambió durante la lectura.");
    }
    return { bytes: data.subarray(0, offset), mode: opened.mode & 0o777 };
  } finally {
    closeSync(fd);
  }
}

export function decodeText(bytes: Uint8Array): string {
  if (bytes.includes(0)) throw new Error("El archivo es binario.");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

function snapshot(root: string, path: string) {
  const target = workspacePath(root, path, true);
  if (!lstatSync(target, { throwIfNoEntry: false })) return { target, bytes: null, hash: null, mode: undefined };
  const { bytes, mode } = readWorkspaceFile(root, path);
  return { target, bytes, hash: hashBytes(bytes), mode };
}

export function replaceFile(
  root: string, path: string, expectedHash: string | null, next: Buffer | null,
  checkpoint?: ToolContext["checkpoint"], mode?: number,
): CheckpointEntry {
  if (next && next.byteLength > maxFileBytes) throw new Error("La edición supera el límite por archivo.");
  const original = snapshot(root, path);
  if (original.hash !== expectedHash) throw new Error("El contenido actual no coincide con la huella esperada.");
  if (next === null && original.bytes === null) throw new Error("El archivo no existe.");
  const entry: CheckpointEntry = {
    path: portablePath(root, original.target), before: original.bytes?.toString("base64") ?? null,
    afterHash: next ? hashBytes(next) : null, ...(original.mode === undefined ? {} : { mode: original.mode }),
  };
  const temporary = next === null ? undefined : join(dirname(original.target), ".scode-" + crypto.randomUUID());
  try {
    if (temporary && next) {
      const permissions = mode ?? original.mode ?? 0o600;
      const fd = openSync(temporary, "wx", permissions);
      try {
        writeFileSync(fd, next);
        if (process.platform !== "win32") fchmodSync(fd, permissions);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
    }
    // The durable checkpoint must exist before the original path changes.
    if (snapshot(root, path).hash !== expectedHash) throw new Error("El contenido cambió durante la preparación.");
    checkpoint?.(entry);
    if (snapshot(root, path).hash !== expectedHash) throw new Error("El contenido cambió antes de aplicar el cambio.");
    if (!temporary) unlinkSync(original.target);
    else if (expectedHash === null) linkSync(temporary, original.target);
    else renameSync(temporary, original.target);
    return entry;
  } finally {
    if (temporary) {
      try { unlinkSync(temporary); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }
}

export function restoreFiles(root: string, entries: readonly CheckpointEntry[]) {
  const paths = new Map<string, CheckpointEntry>();
  const conflicts: Array<{ path: string; reason: string }> = [];
  const conflicted = new Set<string>();
  const restored: string[] = [];
  for (const entry of entries) {
    const key = process.platform === "win32" ? entry.path.toLowerCase() : entry.path;
    const previous = paths.get(key);
    if (conflicted.has(key)) continue;
    if (previous) {
      const before = entry.before === null ? null : hashBytes(Buffer.from(entry.before, "base64"));
      if (previous.afterHash !== before) {
        conflicts.push({ path: entry.path, reason: "La secuencia del checkpoint no es continua." });
        conflicted.add(key);
        continue;
      }
    }
    paths.set(key, previous ? { ...previous, afterHash: entry.afterHash } : { ...entry });
  }
  for (const [key, entry] of paths) {
    if (conflicted.has(key)) continue;
    try {
      const current = snapshot(root, entry.path);
      if (current.hash !== entry.afterHash) throw new Error("El archivo cambió después del checkpoint.");
      const previous = entry.before === null ? null : Buffer.from(entry.before, "base64");
      if (current.hash !== (previous === null ? null : hashBytes(previous))) {
        replaceFile(root, entry.path, current.hash, previous, undefined, entry.mode);
      }
      restored.push(entry.path);
    } catch (error) {
      conflicts.push({ path: entry.path, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return { restored, conflicts };
}
