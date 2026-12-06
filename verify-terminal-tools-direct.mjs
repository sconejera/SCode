#!/usr/bin/env bun

// Direct verification of terminal tools by inspecting the source code
import { readFileSync } from 'fs';
import { join } from 'path';

console.log('=== DIRECT VERIFICATION OF TERMINAL TOOLS ===\n');

try {
  // Read the terminal-tool.ts file directly
  const terminalToolPath = join(process.cwd(), 'packages', 'tools', 'src', 'terminal-tool.ts');
  console.log(`Reading terminal tools from: ${terminalToolPath}\n`);
  
  const content = readFileSync(terminalToolPath, 'utf-8');
  
  // Check that the file contains all expected terminal tool names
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
  
  console.log('1. Checking if all required terminal tool names are defined...\n');
  
  let allFound = true;
  for (const toolName of expectedTerminalToolNames) {
    const isDefined = content.includes(`name: "${toolName}"`) || content.includes(`name: '${toolName}'`);
    console.log(`  ${isDefined ? '✓' : '✗'} ${toolName}: ${isDefined ? 'DEFINED' : 'NOT FOUND'}`);
    if (!isDefined) allFound = false;
  }
  
  if (allFound) {
    console.log('\n✓ All 8 terminal tool names are properly defined in terminal-tool.ts\n');
  } else {
    console.log('\n✗ Some terminal tool names are missing from terminal-tool.ts\n');
  }
  
  console.log('2. Verifying tool count...\n');
  
  // Count how many tools are exported
  const toolDefinitionMatches = content.match(/name:\s*["'][^"']*["']/g);
  if (toolDefinitionMatches) {
    console.log(`  Found ${toolDefinitionMatches.length} tool name definitions`);
    console.log(`  Expected: 8 tool name definitions`);
    console.log(`  Match: ${toolDefinitionMatches.length === 8 ? 'YES' : 'NO'}`);
    
    console.log('\n  Defined tool names:');
    toolDefinitionMatches.forEach((match, index) => {
      const toolName = match.replace(/name:\s*["']([^"']*)["'].*/, '$1');
      console.log(`    ${index + 1}. ${toolName}`);
    });
  } else {
    console.log('  No tool name definitions found');
  }
  
  // Verify all expected names are present
  console.log('\n3. Matching against expected names...\n');
  
  const foundToolNames = toolDefinitionMatches ? 
    toolDefinitionMatches.map(match => match.replace(/name:\s*["']([^"']*)["'].*/, '$1')) : [];
  
  let allExpectedFound = true;
  for (const expectedName of expectedTerminalToolNames) {
    const isFound = foundToolNames.includes(expectedName);
    console.log(`  ${isFound ? '✓' : '✗'} ${expectedName}: ${isFound ? 'PRESENT' : 'MISSING'}`);
    if (!isFound) allExpectedFound = false;
  }
  
  console.log('\n=== FINAL RESULTS ===');
  const overallSuccess = allFound && allExpectedFound && (toolDefinitionMatches?.length === 8);
  const correctCount = toolDefinitionMatches?.length === 8;
  
  console.log(`✓ Tool Definitions Present: ${allFound ? 'PASS' : 'FAIL'}`);
  console.log(`✓ Expected Names Found: ${allExpectedFound ? 'PASS' : 'FAIL'}`);
  console.log(`✓ Correct Tool Count (8): ${correctCount ? 'PASS' : 'FAIL'}`);
  console.log(`\nOVERALL RESULT: ${overallSuccess ? 'SUCCESS - All terminal tools are properly defined!' : 'FAILURE - Issues found with terminal tool definitions!'}`);
  
} catch (error) {
  console.error('Error during direct verification:', error.message);
  console.error('Stack trace:', error.stack);
}
