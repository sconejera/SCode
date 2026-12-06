import { expect, test, describe } from "bun:test";
import { gitTools } from "../packages/tools/src/git.ts";

describe("Git Tools Detailed Validation", () => {
  test("All Git tools have correct schema structure", () => {
    const tools = gitTools();
    
    for (const tool of tools) {
      // Check schema exists and is properly structured
      expect(tool.schema).toBeDefined();
      expect(tool.schema.type).toBe("object");
      expect(tool.schema.properties).toBeDefined();
      expect(tool.schema.additionalProperties).toBe(false);
    }
  });

  test("Git Commit schema validation", () => {
    const tools = gitTools();
    const commitTool = tools.find(t => t.name === "git_commit");
    expect(commitTool).toBeDefined();
    
    if (commitTool) {
      const schema = commitTool.schema;
      expect(schema.required).toContain("message");
      expect(schema.properties.message).toBeDefined();
      expect(schema.properties.message.type).toBe("string");
      expect(schema.properties.allowEmpty).toBeDefined();
      expect(schema.properties.allowEmpty.type).toBe("boolean");
    }
  });

  test("Git Reset schema validation", () => {
    const tools = gitTools();
    const resetTool = tools.find(t => t.name === "git_reset");
    expect(resetTool).toBeDefined();
    
    if (resetTool) {
      const schema = resetTool.schema;
      expect(schema.properties.mode).toBeDefined();
      expect(schema.properties.mode.enum).toEqual(["soft", "mixed", "hard"]);
    }
  });

  test("Git tools have proper metadata", () => {
    const tools = gitTools();
    
    for (const tool of tools) {
      expect(tool.name).toMatch(/^git_/);
      expect(tool.description).toBeDefined();
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.effect).toBe("process");
      expect(typeof tool.run).toBe("function");
    }
  });

  test("Specific Git tool names validation", () => {
    const tools = gitTools();
    const toolNames = tools.map(tool => tool.name);
    
    // Check all expected tools are present
    const expectedTools = [
      "git_status", "git_diff", "git_commit", "git_push", "git_pull",
      "git_checkout", "git_log", "git_branch", "git_merge", "git_add",
      "git_reset", "git_remote", "git_stash", "git_fetch", "git_tag"
    ];
    
    for (const expectedTool of expectedTools) {
      expect(toolNames).toContain(expectedTool);
    }
  });

  test("Git Diff schema validation", () => {
    const tools = gitTools();
    const diffTool = tools.find(t => t.name === "git_diff");
    expect(diffTool).toBeDefined();
    
    if (diffTool) {
      const schema = diffTool.schema;
      expect(schema.properties.staged).toBeDefined();
      expect(schema.properties.staged.type).toBe("boolean");
      expect(schema.properties.filePath).toBeDefined();
    }
  });

  test("Git Log schema validation", () => {
    const tools = gitTools();
    const logTool = tools.find(t => t.name === "git_log");
    expect(logTool).toBeDefined();
    
    if (logTool) {
      const schema = logTool.schema;
      expect(schema.properties.limit).toBeDefined();
      expect(schema.properties.limit.minimum).toBe(1);
      expect(schema.properties.limit.maximum).toBe(100);
      expect(schema.properties.format).toBeDefined();
    }
  });
});
