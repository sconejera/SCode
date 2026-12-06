#!/bin/bash

# SharedPermissionManager Test Runner
# This script runs all tests for the SharedPermissionManager

echo "🚀 Running SharedPermissionManager Test Suite"
echo "=========================================="

# Run all tests
echo "Running all SharedPermissionManager tests..."
bun test tests/shared-permission-manager/

echo ""
echo "✅ Test suite completed!"
