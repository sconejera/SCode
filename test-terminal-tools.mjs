#!/usr/bin/env bun

// Direct verification of terminal tools without complex imports
import { ToolRegistry } from './packages/core/src/tools/registry.ts';

console.log('=== Terminal Tool Registration Verification ===\n');

try {
  // Create a new ToolRegistry instance
  console.log('1. Creating ToolRegistry instance...');
  const registry = new ToolRegistry();
  console.log('✓ ToolRegistry created successfully\n');
  
  // Expected terminal tool names
  const expectedTerminalToolNames = [
    "terminal_create",
    "terminal_write",
    "terminal_resize",
    "terminal_signal",
    "terminal_info",
    "terminal_list",
    "terminal_close",
    "terminal_kill_tree"
  ];
  
  console.log('2. Checking if all 8 terminal tools are registered...');
  
  let allRegistered = true;
  for (const toolName of expectedTerminalToolNames) {
    const isRegistered = registry.hasTool(toolName);
    console.log(`  ${isRegistered ? '✓' : '✗'} ${toolName}: ${isRegistered ? 'REGISTERED' : 'NOT FOUND'}`);
    if (!isRegistered) allRegistered = false;
  }
  
  if (allRegistered) {
    console.log('✓ All 8 terminal tools are registered\n');
  } else {
    console.log('✗ Some terminal tools are missing\n');
  }
  
  console.log('3. Testing individual tool retrieval with getTool()...');
  
  let allRetrievable = true;
  for (const toolName of expectedTerminalToolNames) {
    const tool = registry.getTool(toolName);
    const isRetrievable = tool !== undefined;
    console.log(`  ${isRetrievable ? '✓' : '✗'} ${toolName}: ${isRetrievable ? 'RETRIEVABLE' : 'UNRETRIEVABLE'}`);
    if (!isRetrievable) allRetrievable = false;
    
    // Additional verification of tool structure if retrievable
    if (tool) {
      const hasValidStructure = tool.name && tool.description && tool.effect && tool.schema && tool.run;
      console.log(`    Structure: ${hasValidStructure ? 'VALID' : 'INVALID'}`);
      if (!hasValidStructure) allRetrievable = false;
    }
  }
  
  if (allRetrievable) {
    console.log('✓ All terminal tools can be retrieved with getTool()\n');
  } else {
    console.log('✗ Some terminal tools cannot be retrieved\n');
  }
  
  console.log('4. Checking terminal tools category...');
  const terminalTools = registry.getToolsByCategory("terminal");
  console.log(`  Found ${terminalTools.length} terminal tools in category`);
  
  const terminalToolNames = terminalTools.map(tool => tool.name);
  console.log(`  Terminal tool names: ${terminalToolNames.join(', ')}`);
  
  let allInCategory = true;
  for (const expectedName of expectedTerminalToolNames) {
    const isInCategory = terminalToolNames.includes(expectedName);
    console.log(`  ${isInCategory ? '✓' : '✗'} ${expectedName}: ${isInCategory ? 'IN CATEGORY' : 'NOT IN CATEGORY'}`);
    if (!isInCategory) allInCategory = false;
  }
  
  if (allInCategory) {
    console.log('✓ All terminal tools are correctly categorized\n');
  } else {
    console.log('✗ Some terminal tools are not properly categorized\n');
  }
  
  console.log('5. Verifying exact tool names match specification...');
  const sortedActualNames = terminalToolNames.sort();
  const sortedExpectedNames = expectedTerminalToolNames.sort();
  
  const namesMatch = JSON.stringify(sortedActualNames) === JSON.stringify(sortedExpectedNames);
  console.log(`  Expected names: ${sortedExpectedNames.join(', ')}`);
  console.log(`  Actual names:   ${sortedActualNames.join(', ')}`);
  console.log(`  Names match: ${namesMatch ? 'YES' : 'NO'}`);
  
  // Final summary
  console.log('\n=== FINAL RESULTS ===');
  const overallSuccess = allRegistered && allRetrievable && allInCategory && namesMatch;
  
  console.log(`✓ Tool Registration: ${allRegistered ? 'PASS' : 'FAIL'}`);
  console.log(`✓ Tool Retrieval: ${allRetrievable ? 'PASS' : 'FAIL'}`);
  console.log(`✓ Category Assignment: ${allInCategory ? 'PASS' : 'FAIL'}`);
  console.log(`✓ Correct Names: ${namesMatch ? 'PASS' : 'FAIL'}`);
  console.log(`\nOVERALL RESULT: ${overallSuccess ? 'SUCCESS - All tests passed!' : 'FAILURE - Some tests failed!'}`);
  
} catch (error) {
  console.error('Error during verification:', error.message);
  console.error('Stack trace:', error.stack);
}
