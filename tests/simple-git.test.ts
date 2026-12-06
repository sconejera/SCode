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
});
