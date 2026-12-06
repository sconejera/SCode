/**
 * Security policies and validation functions for process and filesystem operations
 */
export type Permission = "read" | "write" | "execute" | "network";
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
export declare function createReadOnlyPolicy(basePath: string): SecurityPolicy;
/**
 * Creates a workspace-contained policy
 */
export declare function createWorkspacePolicy(basePath: string): SecurityPolicy;
/**
 * Checks if an operation is allowed based on the security policy
 */
export declare function isOperationAllowed(operation: Permission, path: string, policy: SecurityPolicy): boolean;
/**
 * Validates file size against policy limits
 */
export declare function isFileSizeAllowed(size: number, policy: SecurityPolicy): boolean;
/**
 * Validates memory usage against policy limits
 */
export declare function isMemoryAllowed(memory: number, policy: SecurityPolicy): boolean;
