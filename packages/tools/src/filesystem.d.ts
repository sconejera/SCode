import type { ToolContext } from "../../core/src/contracts.ts";
export type CheckpointEntry = Parameters<ToolContext["checkpoint"]>[0];
export declare function hashBytes(bytes: Uint8Array): string;
/**
 * Validates a workspace path with enhanced security checks
 * - Ensures path is within workspace bounds
 * - Detects symbolic links, junctions, and traversal attempts
 * - Audits access to sensitive system paths
 * - Implements TOCTOU protection with double-check pattern
 * - Adds symlink containment for dangerous targets
 * - Checks permissions using shared PermissionManager
 */
export declare function workspacePath(root: string, path: string, missingLeaf?: boolean, permissionLevel?: 'read' | 'write' | 'execute'): string;
export declare function portablePath(root: string, path: string): string;
export declare function readWorkspaceFile(root: string, path: string, maxBytes?: number): {
    bytes: Buffer;
    mode: number;
};
export declare function decodeText(bytes: Uint8Array): string;
export declare function replaceFile(root: string, path: string, expectedHash: string | null, next: Buffer | null, checkpoint?: ToolContext["checkpoint"], mode?: number): CheckpointEntry;
export declare function restoreFiles(root: string, entries: readonly CheckpointEntry[]): {
    restored: string[];
    conflicts: {
        path: string;
        reason: string;
    }[];
};
