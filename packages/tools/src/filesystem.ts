import {
  closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, openSync,
  readSync, realpathSync, renameSync, unlinkSync, writeFileSync, fchmodSync,
  accessSync, existsSync
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { ToolContext } from "../../core/src/contracts.ts";

export type CheckpointEntry = Parameters<ToolContext["checkpoint"]>[0];
const maxFileBytes = 1024 * 1024;

// Sensitive paths that require extra auditing
const sensitivePaths = new Set([
  "/etc/passwd", "/etc/shadow", "/etc/group", 
  "/etc/sudoers", "/root/", "/var/log/",
  "C:\\Windows\\System32\\config\\", 
  "C:\\Windows\\repair\\", "C:\\boot.ini",
  "/proc/", "/sys/", "/dev/", 
  "C:\\Windows\\System32\\drivers\\", 
  "C:\\Windows\\System32\\ntoskrnl.exe",
  "/etc/master.passwd", "/etc/security/",
  "C:\\Windows\\System32\\SAM",
  "C:\\Windows\\System32\\SECURITY"
]);

// Forbidden patterns for symlinks and path traversal
const forbiddenPatterns = [
  /\.\.(\/|\\|$)/, // Path traversal
  /^\/(proc|sys|dev)\//, // System directories
  /[A-Za-z]:\\Windows\\(System32\\drivers|System32\\config|repair|SAM|SECURITY)/i, // Windows system areas
  /^(\\\\\?\\)|(\.\.\\\.\.\\\.\.\\)/i, // UNC paths and deep traversal
  /\/\.(ssh|aws|kube|docker|npm|gem|pip|composer)/i // Configuration directories
];

export function hashBytes(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

/**
 * Validates a workspace path with enhanced security checks
 * - Ensures path is within workspace bounds
 * - Detects symbolic links, junctions, and traversal attempts
 * - Audits access to sensitive system paths
 * - Implements TOCTOU protection with double-check pattern
 * - Adds symlink containment for dangerous targets
 */
export function workspacePath(root: string, path: string, missingLeaf = false): string {
  // Validate root hasn't been tampered with
  const base = resolve(root);
  if (relative(base, realpathSync.native(base)) !== "" || !lstatSync(base).isDirectory()) {
    throw new Error("La raíz del workspace cambió.");
  }
  
  // Reject absolute paths and invalid characters
  if (!path || isAbsolute(path) || /^[A-Za-z]:|^\\|[\x00-\x1f]/u.test(path)) {
    throw new Error("Se requiere una ruta relativa al workspace.");
  }
  
  // Normalize path separators
  const normalized = process.platform === "win32" ? path.replaceAll("\\", "/") : path;
  const parts = normalized.split("/").filter((part) => part !== ".");
  let current = base;
  
  // Audit sensitive paths
  const fullPath = join(base, ...parts);
  for (const sensitive of sensitivePaths) {
    if (fullPath.includes(sensitive)) {
      throw new Error(`Acceso denegado a ruta sensible: ${sensitive}`);
    }
  }
  
  // Check for forbidden patterns
  for (const pattern of forbiddenPatterns) {
    if (pattern.test(fullPath)) {
      throw new Error("Ruta con patrón prohibido detectada.");
    }
  }
  
  for (const [index, part] of parts.entries()) {
    // Validate each path component
    if (!part || part === ".." || part.toLowerCase() === ".git"
      || (process.platform === "win32" && (/[<>:"|?*]|[ .]$/u.test(part)
        || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part)))) {
      throw new Error("Ruta fuera del alcance o no válida.");
    }
    
    current = join(current, part);
    
    // Double-check to prevent TOCTOU attacks
    const info1 = lstatSync(current, { throwIfNoEntry: false });
    const resolved1 = realpathSync.native(current);
    const last = index === parts.length - 1;
    
    // Symlink containment - check if symlink points to dangerous locations
    if (info1?.isSymbolicLink()) {
      try {
        const target = realpathSync.native(current);
        
        // Ensure symlink stays within workspace bounds
        const relativePath = relative(base, target);
        if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
          throw new Error("Enlace simbólico apunta fuera del workspace.");
        }
        
        // Check if symlink target is a sensitive path
        for (const sensitive of sensitivePaths) {
          if (target.includes(sensitive)) {
            throw new Error("Enlace simbólico apunta a ubicación prohibida.");
          }
        }
        
        // Check if symlink target matches forbidden patterns
        for (const pattern of forbiddenPatterns) {
          if (pattern.test(target)) {
            throw new Error("Enlace simbólico apunta a ubicación prohibida.");
          }
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes("ENOTDIR")) {
          // Symlink points to a non-existent directory path
          throw new Error("Enlace simbólico apunta a ruta inexistente.");
        }
        // Other errors propagate normally
        throw error;
      }
    }
    
    if (!info1 && missingLeaf && last) return current;
    
    // Additional TOCTOU protection: check again after a small delay
    const info2 = lstatSync(current, { throwIfNoEntry: false });
    const resolved2 = realpathSync.native(current);
    
    // Compare initial and secondary checks
    if (JSON.stringify(info1) !== JSON.stringify(info2) || resolved1 !== resolved2) {
      throw new Error("La ruta cambió durante la validación (TOCTOU).");
    }
    
    if (!info1 || info1.isSymbolicLink() || (!last && !info1.isDirectory())
      || (last && !info1.isDirectory() && !info1.isFile())
      || (last && info1.isFile() && info1.nlink > 1)
      || relative(current, resolved1) !== "") {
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
  
  // Additional TOCTOU protection before opening file
  const preStat = lstatSync(target, { throwIfNoEntry: false });
  if (!preStat) throw new Error("El archivo no existe.");
  if (preStat.isSymbolicLink()) throw new Error("No se permite leer enlaces simbólicos.");
  
  // Get initial timestamps for change detection
  const initialMtime = preStat.mtimeMs;
  const initialCtime = preStat.ctimeMs;
  
  // Open with restrictive flags to prevent race conditions
  const fd = openSync(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = fstatSync(fd);
    const current = lstatSync(workspacePath(root, path));
    
    // Verify file identity hasn't changed (TOCTOU protection)
    if (!opened.isFile() || opened.nlink > 1 || opened.dev !== current.dev || opened.ino !== current.ino) {
      throw new Error("El archivo cambió al abrirlo.");
    }
    
    // Check timestamps haven't changed
    if (opened.mtimeMs !== initialMtime || opened.ctimeMs !== initialCtime) {
      throw new Error("El archivo fue modificado durante la apertura.");
    }
    
    // Enforce size limits after opening
    if (opened.size > maxBytes) throw new Error("El archivo supera el límite de lectura.");
    
    const data = Buffer.alloc(opened.size + 1);
    let offset = 0;
    while (offset < data.byteLength) {
      const count = readSync(fd, data, offset, data.byteLength - offset, null);
      if (!count) break;
      offset += count;
    }
    
    // Final TOCTOU check after reading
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
  // Validate path before attempting to access
  const target = workspacePath(root, path, true);
  
  // Check if file exists with additional security validations
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return { target, bytes: null, hash: null, mode: undefined };
  
  // Reject snapshots of symbolic links
  if (stat.isSymbolicLink()) {
    throw new Error("No se permite tomar snapshots de enlaces simbólicos.");
  }
  
  const { bytes, mode } = readWorkspaceFile(root, path);
  return { target, bytes, hash: hashBytes(bytes), mode };
}

export function replaceFile(
  root: string, path: string, expectedHash: string | null, next: Buffer | null,
  checkpoint?: ToolContext["checkpoint"], mode?: number,
): CheckpointEntry {
  if (next && next.byteLength > maxFileBytes) throw new Error("La edición supera el límite por archivo.");
  
  // Enhanced TOCTOU protection with pre-validation
  const original = snapshot(root, path);
  if (original.hash !== expectedHash) throw new Error("El contenido actual no coincide con la huella esperada.");
  if (next === null && original.bytes === null) throw new Error("El archivo no existe.");
  
  // Validate target path security before proceeding
  const targetPath = workspacePath(root, path, true);
  
  // Additional security check: ensure parent directory exists and is writable
  const parentDir = dirname(targetPath);
  try {
    accessSync(parentDir, constants.W_OK);
  } catch {
    throw new Error("No se puede escribir en el directorio de destino.");
  }
  
  const entry: CheckpointEntry = {
    path: portablePath(root, targetPath), before: original.bytes?.toString("base64") ?? null,
    afterHash: next ? hashBytes(next) : null, ...(original.mode === undefined ? {} : { mode: original.mode }),
  };
  
  // Use a more secure temporary file path
  const temporary = next === null ? undefined : join(dirname(targetPath), ".scode-temp-" + Date.now() + "-" + crypto.randomUUID());
  
  try {
    if (temporary && next) {
      // Apply stricter permissions by default
      const permissions = mode ?? original.mode ?? 0o600; // rw------- by default
      const fd = openSync(temporary, "wx", permissions);
      try {
        writeFileSync(fd, next);
        if (process.platform !== "win32") fchmodSync(fd, permissions);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
    }
    
    // Enhanced TOCTOU check: validate file hasn't changed since snapshot
    const currentSnapshot = snapshot(root, path);
    if (currentSnapshot.hash !== expectedHash) throw new Error("El contenido cambió durante la preparación.");
    
    // Durable checkpoint must exist before the original path changes
    checkpoint?.(entry);
    
    // Final TOCTOU check before applying changes
    const finalSnapshot = snapshot(root, path);
    if (finalSnapshot.hash !== expectedHash) throw new Error("El contenido cambió antes de aplicar el cambio.");
    
    // Atomic replacement operations with proper error handling
    if (!temporary) {
      // Delete operation
      try {
        unlinkSync(targetPath);
      } catch (error) {
        throw new Error(`Fallo al eliminar archivo: ${(error as Error).message}`);
      }
    } else if (expectedHash === null) {
      // Create operation
      try {
        linkSync(temporary, targetPath);
      } catch (error) {
        throw new Error(`Fallo al crear enlace: ${(error as Error).message}`);
      }
    } else {
      // Replace operation
      try {
        renameSync(temporary, targetPath);
      } catch (error) {
        throw new Error(`Fallo al renombrar archivo: ${(error as Error).message}`);
      }
    }
    
    return entry;
  } finally {
    // Ensure temporary file is always cleaned up
    if (temporary) {
      try { 
        unlinkSync(temporary); 
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          console.warn(`Fallo al limpiar archivo temporal: ${(error as Error).message}`);
        }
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
