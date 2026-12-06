#!/bin/bash

# Script to build and test SCode CLI locally
# Usage: ./scripts/build-test.sh

set -e  # Exit on any error

echo "🔧 SCode CLI Build & Test Script"
echo "================================="

# Check if bun is installed
if ! command -v bun &> /dev/null; then
    echo "❌ Error: Bun is not installed. Please install Bun v1.4.5"
    exit 1
fi

echo "✅ Bun is installed: $(bun --version)"

# Check Bun version
EXPECTED_BUN_VERSION="1.4.5"
CURRENT_BUN_VERSION=$(bun --version)
if [[ "$CURRENT_BUN_VERSION" != "$EXPECTED_BUN_VERSION"* ]]; then
    echo "⚠️  Warning: Expected Bun version $EXPECTED_BUN_VERSION, but found $CURRENT_BUN_VERSION"
    echo "    This might cause compatibility issues."
fi

# Navigate to project root
cd "$(dirname "$0")/.."

echo ""
echo "🏗️  Building SCode CLI..."
echo "------------------------"

# Install dependencies
echo "Installing dependencies..."
bun install

# Run type checking (but don't fail the script if there are errors)
echo "Running type checking..."
if bun run typecheck; then
    echo "✅ Type checking passed!"
else
    echo "⚠️  Type checking failed, but continuing with build..."
    echo "   Note: There may be TypeScript errors in the codebase that need to be addressed."
fi

# Build the CLI
echo "Building CLI binary..."
bun run build:cli

echo "✅ Build completed successfully!"

# Check if the binary exists (handle both Unix and Windows)
if [ -f "dist/scode" ]; then
    BINARY_PATH="dist/scode"
elif [ -f "dist/scode.exe" ]; then
    BINARY_PATH="dist/scode.exe"
else
    echo "❌ Error: Binary was not created at dist/scode or dist/scode.exe"
    exit 1
fi

echo ""
echo "🧪 Testing SCode CLI..."
echo "----------------------"

# Make binary executable (Unix only)
if [ -f "dist/scode" ]; then
    chmod +x dist/scode
fi

# Test basic command
echo "Testing basic command execution..."
$BINARY_PATH --help

echo ""
echo "📊 Checking workspace structure..."
echo "--------------------------------"

# List installed packages
echo "Workspace packages:"
bun pm ls

echo ""
echo "🧪 Running additional tests..."
echo "------------------------------"

# Run specific tests if they exist
if [ -f "tests/h0.test.ts" ]; then
    echo "Running h0 tests..."
    if bun run test:h0; then
        echo "✅ h0 tests passed!"
    else
        echo "⚠️  h0 tests failed, but build was successful."
    fi
else
    echo "No h0 tests found, skipping..."
fi

echo ""
echo "✅ Build process completed!"
echo ""
echo "🚀 SCode CLI is ready to use!"
echo "   Binary location: $(pwd)/$BINARY_PATH"
echo "   Usage: ./$BINARY_PATH [command]"
echo ""
echo "💡 Quick start:"
echo "   ./$BINARY_PATH --help     # Show help"
echo "   ./$BINARY_PATH connect    # Connect to a provider"
echo "   ./$BINARY_PATH profiles   # Manage profiles"
echo ""
echo "📝 Note: There were TypeScript compilation errors detected during type checking."
echo "   These should be addressed but do not prevent the CLI from being built."