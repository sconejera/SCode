import {
  closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, openSync,
  readSync, realpathSync, renameSync, unlinkSync, writeFileSync, fchmodSync,
  accessSync, existsSync
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { ToolContext } from "../../core/src/contracts";
import { ServiceLocator } from "../../core/src/ServiceLocator";
import type { PermissionRequest } from "../../core/src/types";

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
 * - Checks permissions using shared PermissionManager
 */
export function workspacePath(root: string, path: string, missingLeaf = false, permissionLevel: 'read' | 'write' | 'execute' = 'read'): string {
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
  
  // Check permissions using shared PermissionManager
