"use strict";
/**
 * Security policies and validation functions for process and filesystem operations
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createReadOnlyPolicy = createReadOnlyPolicy;
exports.createWorkspacePolicy = createWorkspacePolicy;
exports.isOperationAllowed = isOperationAllowed;
exports.isFileSizeAllowed = isFileSizeAllowed;
exports.isMemoryAllowed = isMemoryAllowed;
/**
 * Creates a read-only policy for filesystem operations
 */
function createReadOnlyPolicy(basePath) {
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
        permissions: new Set(["read"]),
        maxFileSize: 1024 * 1024 // 1MB limit
    };
}
/**
 * Creates a workspace-contained policy
 */
function createWorkspacePolicy(basePath) {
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
        permissions: new Set(["read", "write", "execute"]),
        maxFileSize: 10 * 1024 * 1024 // 10MB limit
    };
}
/**
 * Checks if an operation is allowed based on the security policy
 */
function isOperationAllowed(operation, path, policy) {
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
function isFileSizeAllowed(size, policy) {
    if (policy.maxFileSize === undefined) {
        return true;
    }
    return size <= policy.maxFileSize;
}
/**
 * Validates memory usage against policy limits
 */
function isMemoryAllowed(memory, policy) {
    if (policy.maxMemory === undefined) {
        return true;
    }
    return memory <= policy.maxMemory;
}
