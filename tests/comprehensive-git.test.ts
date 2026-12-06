import { expect, test, describe } from "bun:test";
import { gitTools } from "../packages/tools/src/git.ts";

describe("Git Tools Implementation", () => {
  test("Should register all Git tools", () => {
    const tools = gitTools();
    expect(tools).toHaveLength(15);
    
    const toolNames = tools.map(tool => tool.name);
    expect(toolNames).toContain("git_status");
    expect(toolNames).toContain("git_diff");
    expect(toolNames).toContain("git_commit");
    expect(toolNames).toContain("git_push");
    expect(toolNames).toContain("git_pull");
    expect(toolNames).toContain("git_checkout");
    expect(toolNames).toContain("git_log");
    expect(toolNames).toContain("git_branch");
    expect(toolNames).toContain("git_merge");
    expect(toolNames).toContain("git_add");
    expect(toolNames).toContain("git_reset");
    expect(toolNames).toContain("git_remote");
    expect(toolNames).toContain("git_stash");
    expect(toolNames).toContain("git_fetch");
    expect(toolNames).toContain("git_tag");
    
    // Check that all tools have proper structure
    for (const tool of tools) {
      expect(tool.name).toMatch(/^git_/);
      expect(tool.description).toBeTruthy();
      expect(tool.effect).toBe("process");
      expect(tool.schema).toBeDefined();
      expect(typeof tool.run).toBe("function");
    }
  });

  test("Git Commit Tool Validation", () => {
    const tools = gitTools();
    const commitTool = tools.find(t => t.name === "git_commit");
    expect(commitTool).toBeDefined();
    
    if (commitTool) {
      // Check schema has required properties
      expect(commitTool.schema).toBeDefined();
      expect(commitTool.schema.required).toContain("message");
    }
  });

  test("Git Reset Tool Validation", () => {
    const tools = gitTools();
    const resetTool = tools.find(t => t.name === "git_reset");
    expect(resetTool).toBeDefined();
    
    if (resetTool) {
      // Check schema validation for mode
      expect(resetTool.schema).toBeDefined();
      const modeProperty = resetTool.schema.properties.mode;
      expect(modeProperty).toBeDefined();
      expect(modeProperty.enum).toEqual(["soft", "mixed", "hard"]);
    }
  });

  test("Git Schema Definitions", () => {
    const tools = gitTools();
    
    // Check that all tools have valid schemas with required properties
    for (const tool of tools) {
      expect(tool.schema).toBeDefined();
      expect(tool.schema.type).toBe("object");
      
      // All tools should have additionalProperties: false for security
      expect(tool.schema.additionalProperties).toBe(false);
    }
  });
});
