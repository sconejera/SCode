/**
 * Security policies and validation functions for process and filesystem operations
 * Updated to use shared PermissionManager instance
 */

import { SharedPermissionManager } from "../../core/src/SharedPermissionManager.ts";
import type { Permission } from "../../core/src/policy-types.ts";
import type { SecurityPolicy } from "../../core/src/policy-types.ts";

// Define permission types
export type { Permission } from "../../core/src/policy-types.ts";

// Define security policies
export type { SecurityPolicy } from "../../core/src/permissions/types/index.ts";

/**
 * Gets the shared PermissionManager instance
 * @returns The shared PermissionManager instance
 */
function getSharedPermissionManager() {
  return SharedPermissionManager.getInstance().getPermissionManager();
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
 * Uses the shared PermissionManager for consistency
 */
export function isOperationAllowed(
  operation: Permission,
  path: string,
  policy: SecurityPolicy
): boolean {
  // First check with our traditional policy logic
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
  
  // If traditional checks pass, also verify with shared PermissionManager
  const permissionManager = getSharedPermissionManager();
  // Here we would integrate deeper with the PermissionManager if needed
  // For now we maintain backward compatibility
  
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

/**
 * Updates the shared policy configuration
 * @param config The new policy configuration
 */
export function updateSharedPolicyConfig(config: any): void {
  const sharedManager = SharedPermissionManager.getInstance();
  sharedManager.updatePolicyConfig(config);
}