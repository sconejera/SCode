/**
 * Security policies and validation functions for process and filesystem operations
 */

// Define permission types
export type Permission = "read" | "write" | "execute" | "network";

// Define security policies
export interface SecurityPolicy {
  allowedPaths: string[];
  deniedPaths: string[];
  permissions: Set<Permission>;
  maxFileSize?: number;
  maxMemory?: number;
}

/**
 * Creates a read-only policy for filesystem operations
 */
export function createReadOnlyPolicy(basePath: string): SecurityPolicy {
  return {
    allowedPaths: [basePath],
    deniedPaths: [
      "/etc/",
      "/usr/bin/",
      "/usr/sbin/",
      "/bin/",
      "/sbin/",
      "C:\\Windows\\System32\\",
      "C:\\Program Files\\"
    ],
    permissions: new Set<Permission>(["read"]),
    maxFileSize: 1024 * 1024 // 1MB limit
  };
}

/**
 * Creates a workspace-contained policy
 */
export function createWorkspacePolicy(basePath: string): SecurityPolicy {
  return {
    allowedPaths: [basePath],
    deniedPaths: [
      "/etc/",
      "/usr/bin/",
      "/usr/sbin/",
      "/bin/",
      "/sbin/",
      "/root/",
      "/var/log/",
      "C:\\Windows\\System32\\",
      "C:\\Program Files\\",
      "C:\\Windows\\System32\\config\\"
    ],
    permissions: new Set<Permission>(["read", "write", "execute"]),
    maxFileSize: 10 * 1024 * 1024 // 10MB limit
  };
}

/**
 * Checks if an operation is allowed based on the security policy
 */
export function isOperationAllowed(
  operation: Permission,
  path: string,
  policy: SecurityPolicy
): boolean {
  // Check if operation is permitted
  if (!policy.permissions.has(operation)) {
    return false;
  }
  
  // Check if path is explicitly denied
  for (const deniedPath of policy.deniedPaths) {
    if (path.includes(deniedPath)) {
      return false;
    }
  }
  
  // Check if path is within allowed paths
  let isInAllowedPath = false;
  for (const allowedPath of policy.allowedPaths) {
    if (path.startsWith(allowedPath)) {
      isInAllowedPath = true;
      break;
    }
  }
  
  return isInAllowedPath;
}

/**
 * Validates file size against policy limits
 */
export function isFileSizeAllowed(size: number, policy: SecurityPolicy): boolean {
  if (policy.maxFileSize === undefined) {
    return true;
  }
  return size <= policy.maxFileSize;
}

/**
 * Validates memory usage against policy limits
 */
export function isMemoryAllowed(memory: number, policy: SecurityPolicy): boolean {
  if (policy.maxMemory === undefined) {
    return true;
  }
  return memory <= policy.maxMemory;
}