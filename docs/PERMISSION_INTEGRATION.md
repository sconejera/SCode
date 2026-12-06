# Permission System Integration Guide

This guide explains how the permission system has been integrated with the various tools in the SCode platform.

## Overview

The permission system has been integrated with all major tools to ensure that operations are only performed when appropriate permissions are granted. This includes filesystem operations, terminal operations, web operations, and Git operations.

## Tool Integrations

### Filesystem Tool

The filesystem tool now uses the `PermissionManager` to verify permissions before performing any operations:

- **Read Operations**: Verified with `read` permission level
- **Write Operations**: Verified with `write` permission level
- **Path Validation**: Uses `workspacePath` function which now accepts permission level parameters

### Terminal Tool

All terminal operations now check permissions before execution:

- **Create Terminal**: Requires `execute` permission on the working directory
- **Write to Terminal**: Requires `execute` permission
- **Resize Terminal**: Requires `execute` permission
- **Send Signal**: Requires `execute` permission
- **Get Info**: Requires `read` permission
- **List Terminals**: Requires `read` permission
- **Close Terminal**: Requires `execute` permission
- **Kill Process Tree**: Requires `execute` permission

### Web Search Tool

Web operations check permissions before network access:

- **Web Search**: Requires `execute` permission
- **Web Scraping**: Requires `execute` permission

### Git Tool

Git operations check permissions before executing commands:

- **All Git Commands**: Require `execute` permission on the repository directory

## Implementation Details

### Permission Checking Pattern

All tools follow a consistent pattern for permission checking:

```typescript
// Create permission manager instance
const permissionManager = new PermissionManager();

// Define permission request
const permissionRequest: PermissionRequest = {
  filePath: context.root, // or specific file path
  permissionLevel: 'execute', // or 'read' or 'write'
  operation: 'operation_name'
};

// Check permission
const hasPermission = await permissionManager.checkPermission(permissionRequest);
if (!hasPermission) {
  throw new Error("Permission denied for operation");
}

// Proceed with operation
```

### Path Validation

The `workspacePath` function in the filesystem tool has been enhanced to accept a permission level parameter, allowing for more granular permission checking during path validation.

## Testing

A comprehensive test suite has been added in `tests/permission-integration.test.ts` to verify that:

1. All tool operations properly check permissions
2. Denied permissions correctly prevent operations
3. Allowed permissions correctly permit operations
4. Path safety mechanisms work correctly

## Future Improvements

Potential future enhancements include:

1. More granular permission levels for specific operations
2. User-facing permission request UI for interactive approval
3. Persistent permission policies for recurring operations
4. Enhanced logging and auditing of permission decisions