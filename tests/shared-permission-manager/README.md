# SharedPermissionManager Test Suite

This directory contains comprehensive tests for the SharedPermissionManager implementation, ensuring that all tools correctly use the same PermissionManager instance.

## Test Categories

### Unit Tests
- **File**: `shared-permission-manager.unit.test.ts`
- **Purpose**: Tests the basic functionality of the SharedPermissionManager singleton pattern
- **Coverage**:
  - Singleton instance creation and retrieval
  - Initialization with default and custom configurations
  - Getting PermissionManager instances
  - Updating policy configurations
  - Reset functionality

### Functionality Tests
- **File**: `shared-permission-manager.functionality.test.ts`
- **Purpose**: Tests the core functionality of SharedPermissionManager
- **Coverage**:
  - Basic functionality verification
  - Permission checking using shared manager
  - Configuration management
  - Tool integration

### Integration Tests
- **File**: `shared-permission-manager.integration.test.ts`
- **Purpose**: Tests that all tools correctly use the same SharedPermissionManager instance
- **Coverage**:
  - Shared instance across different tool types
  - Configuration changes reflection across tools
  - Cross-tool permission consistency
  - Tool integration verification

### Performance Tests
- **File**: `shared-permission-manager.performance.test.ts`
- **Purpose**: Tests that using shared instances provides better performance
- **Coverage**:
  - Instance creation performance comparison
  - Memory usage efficiency
  - Concurrency performance
  - Stability over time

### Edge Cases Tests
- **File**: `shared-permission-manager.edge-cases.test.ts`
- **Purpose**: Tests behavior under unusual or extreme conditions
- **Coverage**:
  - Configuration updates with edge cases
  - Concurrent access patterns
  - Error conditions
  - Boundary conditions

### Error Handling Tests
- **File**: `shared-permission-manager.error-handling.test.ts`
- **Purpose**: Tests proper error handling and messaging
- **Coverage**:
  - Initialization errors
  - Runtime error handling
  - Error message quality
  - Recovery from error states
  - Edge case error handling

## Running Tests

To run all SharedPermissionManager tests:

```bash
bun test tests/shared-permission-manager/
```

To run a specific test category:

```bash
bun test tests/shared-permission-manager/shared-permission-manager.unit.test.ts
bun test tests/shared-permission-manager/shared-permission-manager.integration.test.ts
# etc.
```

## Test Goals

These tests verify that:

1. ✅ All tools obtain the same instance of PermissionManager
2. ✅ Permission verification functionality works correctly
3. ✅ Error messages are appropriate when permissions are denied
4. ✅ Performance is better with shared instances
5. ✅ Edge cases like policy configuration updates are handled properly
6. ✅ Error handling is robust and user-friendly
7. ✅ Memory usage is efficient
8. ✅ Concurrent access is handled properly

## Key Features Verified

- **Singleton Pattern**: Ensures only one instance exists
- **Lazy Initialization**: Manager initializes only when needed
- **Configuration Management**: Policy updates are correctly applied
- **Cross-Tool Consistency**: All tools use the same permission decisions
- **Performance Optimization**: Shared instances reduce overhead
- **Error Resilience**: Graceful handling of invalid configurations
- **Memory Efficiency**: Minimal memory footprint
- **Thread Safety**: Safe concurrent access from multiple tools
