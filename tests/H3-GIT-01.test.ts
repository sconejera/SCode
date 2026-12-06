import { describe, test, expect, beforeEach, vi, afterEach } from "bun:test";
import { gitTools } from "../packages/tools/src/git";
import type { Tool } from "../packages/core/src/contracts";

// Mock dependencies to avoid actual Git operations
vi.mock("../../platform/src/process.ts", () => {
  return {
    runPiped: vi.fn().mockResolvedValue({
      exitCode: 0,
      stdout: "",
      stderr: "",
      stopReason: null,
      outputDrained: true
    })
  };
});

vi.mock("./filesystem.ts", () => {
  return {
    workspacePath: vi.fn().mockImplementation((root, path) => `${root}/${path}`)
  };
});

vi.mock("./security.ts", () => {
  return {
    createWorkspacePolicy: vi.fn().mockReturnValue({}),
    isOperationAllowed: vi.fn().mockReturnValue(true)
  };
});

vi.mock("node:fs", () => {
  return {
    lstatSync: vi.fn().mockReturnValue({
      isDirectory: vi.fn().mockReturnValue(true)
    })
  };
});

// Mock the permission manager to avoid actual permission checks
vi.mock("../packages/core/src/permissions", () => {
  return {
    PermissionManager: class {
      async checkPermission() {
        return true; // Always allow permissions in tests
      }
    }
  };
});

describe("H3-GIT-01: Git Tools Registration and Structure", () => {
  let tools: Tool[];

  beforeEach(() => {
    tools = gitTools();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  test("should register all Git tools", () => {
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
  });

  test("should have proper tool structure", () => {
    tools.forEach(tool => {
      expect(tool).toHaveProperty("name");
      expect(tool).toHaveProperty("description");
      expect(tool).toHaveProperty("effect");
      expect(tool).toHaveProperty("schema");
      expect(tool).toHaveProperty("run");
      
      expect(typeof tool.name).toBe("string");
      expect(typeof tool.description).toBe("string");
      expect(typeof tool.effect).toBe("string");
      expect(typeof tool.schema).toBe("object");
      expect(typeof tool.run).toBe("function");
    });
  });

  test("should have correct effects for each tool", () => {
    tools.forEach(tool => {
      // All Git tools should have "process" effect as they execute Git commands
      expect(tool.effect).toBe("process");
    });
  });

  test("should have proper descriptions in Spanish", () => {
    const descriptions = tools.map(tool => tool.description);
    
    // Check that descriptions are meaningful and in Spanish
    descriptions.forEach(desc => {
      expect(typeof desc).toBe("string");
      expect(desc.length).toBeGreaterThan(10);
      // Basic check for Spanish content
      expect(desc).toMatch(/[áéíóúñ]/);
    });
  });

  test("should have unique tool names", () => {
    const toolNames = tools.map(tool => tool.name);
    const uniqueNames = [...new Set(toolNames)];
    expect(toolNames).toHaveLength(uniqueNames.length);
  });
});

describe("H3-GIT-02: Git Tools Schema Validation", () => {
  let tools: Tool[];

  beforeEach(() => {
    tools = gitTools();
  });

  test("git_status should have correct schema", () => {
    const statusTool = tools.find(tool => tool.name === "git_status");
    expect(statusTool).toBeDefined();
    
    const schema = statusTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    // git_status has no required fields
  });

  test("git_diff should have correct schema", () => {
    const diffTool = tools.find(tool => tool.name === "git_diff");
    expect(diffTool).toBeDefined();
    
    const schema = diffTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties).toHaveProperty("staged");
    expect(schema.properties).toHaveProperty("filePath");
    
    expect(schema.properties.staged).toHaveProperty("type", "boolean");
    expect(schema.properties.filePath).toHaveProperty("type", "string");
  });

  test("git_commit should have correct schema", () => {
    const commitTool = tools.find(tool => tool.name === "git_commit");
    expect(commitTool).toBeDefined();
    
    const schema = commitTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("message");
    
    expect(schema.properties.message).toHaveProperty("type", "string");
    expect(schema.properties.message).toHaveProperty("minLength", 1);
    expect(schema.properties.allowEmpty).toHaveProperty("type", "boolean");
  });

  test("git_push should have correct schema", () => {
    const pushTool = tools.find(tool => tool.name === "git_push");
    expect(pushTool).toBeDefined();
    
    const schema = pushTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.remote).toHaveProperty("type", "string");
    expect(schema.properties.branch).toHaveProperty("type", "string");
    expect(schema.properties.setUpstream).toHaveProperty("type", "boolean");
    expect(schema.properties.force).toHaveProperty("type", "boolean");
  });

  test("git_pull should have correct schema", () => {
    const pullTool = tools.find(tool => tool.name === "git_pull");
    expect(pullTool).toBeDefined();
    
    const schema = pullTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.remote).toHaveProperty("type", "string");
    expect(schema.properties.branch).toHaveProperty("type", "string");
    expect(schema.properties.rebase).toHaveProperty("type", "boolean");
  });

  test("git_checkout should have correct schema", () => {
    const checkoutTool = tools.find(tool => tool.name === "git_checkout");
    expect(checkoutTool).toBeDefined();
    
    const schema = checkoutTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.branch).toHaveProperty("type", "string");
    expect(schema.properties.filePath).toHaveProperty("type", "string");
    expect(schema.properties.create).toHaveProperty("type", "boolean");
  });

  test("git_log should have correct schema", () => {
    const logTool = tools.find(tool => tool.name === "git_log");
    expect(logTool).toBeDefined();
    
    const schema = logTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.limit).toHaveProperty("type", "integer");
    expect(schema.properties.format).toHaveProperty("type", "string");
    expect(schema.properties.branch).toHaveProperty("type", "string");
    expect(schema.properties.author).toHaveProperty("type", "string");
    expect(schema.properties.since).toHaveProperty("type", "string");
    expect(schema.properties.path).toHaveProperty("type", "string");
  });

  test("git_branch should have correct schema", () => {
    const branchTool = tools.find(tool => tool.name === "git_branch");
    expect(branchTool).toBeDefined();
    
    const schema = branchTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.list).toHaveProperty("type", "boolean");
    expect(schema.properties.create).toHaveProperty("type", "string");
    expect(schema.properties.delete).toHaveProperty("type", "string");
    expect(schema.properties.move).toHaveProperty("type", "string");
    expect(schema.properties.force).toHaveProperty("type", "boolean");
  });

  test("git_merge should have correct schema", () => {
    const mergeTool = tools.find(tool => tool.name === "git_merge");
    expect(mergeTool).toBeDefined();
    
    const schema = mergeTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    expect(schema).toHaveProperty("required");
    
    expect(schema.required).toContain("branch");
    
    expect(schema.properties.branch).toHaveProperty("type", "string");
    expect(schema.properties.noCommit).toHaveProperty("type", "boolean");
    expect(schema.properties.squash).toHaveProperty("type", "boolean");
    expect(schema.properties.noFastForward).toHaveProperty("type", "boolean");
  });

  test("git_add should have correct schema", () => {
    const addTool = tools.find(tool => tool.name === "git_add");
    expect(addTool).toBeDefined();
    
    const schema = addTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.filePath).toHaveProperty("type", "string");
    expect(schema.properties.all).toHaveProperty("type", "boolean");
  });

  test("git_reset should have correct schema", () => {
    const resetTool = tools.find(tool => tool.name === "git_reset");
    expect(resetTool).toBeDefined();
    
    const schema = resetTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.mode).toHaveProperty("type", "string");
    expect(schema.properties.mode).toHaveProperty("enum", ["soft", "mixed", "hard"]);
    expect(schema.properties.commit).toHaveProperty("type", "string");
    expect(schema.properties.filePath).toHaveProperty("type", "string");
  });

  test("git_remote should have correct schema", () => {
    const remoteTool = tools.find(tool => tool.name === "git_remote");
    expect(remoteTool).toBeDefined();
    
    const schema = remoteTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.action).toHaveProperty("type", "string");
    expect(schema.properties.action).toHaveProperty("enum", ["list", "add", "remove"]);
    expect(schema.properties.name).toHaveProperty("type", "string");
    expect(schema.properties.url).toHaveProperty("type", "string");
  });

  test("git_stash should have correct schema", () => {
    const stashTool = tools.find(tool => tool.name === "git_stash");
    expect(stashTool).toBeDefined();
    
    const schema = stashTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.action).toHaveProperty("type", "string");
    expect(schema.properties.action).toHaveProperty("enum", ["save", "pop", "list", "drop"]);
    expect(schema.properties.message).toHaveProperty("type", "string");
    expect(schema.properties.stashRef).toHaveProperty("type", "string");
  });

  test("git_fetch should have correct schema", () => {
    const fetchTool = tools.find(tool => tool.name === "git_fetch");
    expect(fetchTool).toBeDefined();
    
    const schema = fetchTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.remote).toHaveProperty("type", "string");
    expect(schema.properties.prune).toHaveProperty("type", "boolean");
    expect(schema.properties.all).toHaveProperty("type", "boolean");
  });

  test("git_tag should have correct schema", () => {
    const tagTool = tools.find(tool => tool.name === "git_tag");
    expect(tagTool).toBeDefined();
    
    const schema = tagTool?.schema as any;
    expect(schema).toHaveProperty("type", "object");
    expect(schema).toHaveProperty("properties");
    
    expect(schema.properties.list).toHaveProperty("type", "boolean");
    expect(schema.properties.create).toHaveProperty("type", "string");
    expect(schema.properties.delete).toHaveProperty("type", "string");
    expect(schema.properties.message).toHaveProperty("type", "string");
    expect(schema.properties.annotated).toHaveProperty("type", "boolean");
  });
});

describe("H3-GIT-03: Git Tools Integration and Consistency", () => {
  let tools: Tool[];

  beforeEach(() => {
    tools = gitTools();
  });

  test("should maintain consistent naming convention", () => {
    const toolNames = tools.map(tool => tool.name);
    
    // All tool names should start with "git_"
    toolNames.forEach(name => {
      expect(name).toMatch(/^git_/);
    });
    
    // Tool names should be descriptive and unique
    const verbs = toolNames.map(name => name.split("_")[1]);
    const uniqueVerbs = [...new Set(verbs)];
    expect(verbs.length).toBeGreaterThanOrEqual(uniqueVerbs.length * 0.8); // Allow some duplicates like getters
  });

  test("should have comprehensive Git coverage", () => {
    const toolVerbs = tools.map(tool => tool.name.split("_")[1]);
    
    // Should cover essential Git operations
    expect(toolVerbs).toContain("status");
    expect(toolVerbs).toContain("diff");
    expect(toolVerbs).toContain("commit");
    expect(toolVerbs).toContain("push");
    expect(toolVerbs).toContain("pull");
    expect(toolVerbs).toContain("checkout");
    expect(toolVerbs).toContain("log");
    expect(toolVerbs).toContain("branch");
    expect(toolVerbs).toContain("merge");
    expect(toolVerbs).toContain("add");
    expect(toolVerbs).toContain("reset");
  });

  test("should return consistent tool array structure", () => {
    const tools1 = gitTools();
    const tools2 = gitTools();
    
    expect(tools1.length).toBe(tools2.length);
    
    // Should have same tools in same order
    for (let i = 0; i < tools1.length; i++) {
      expect(tools1[i].name).toBe(tools2[i].name);
    }
  });

  test("should handle schema validation correctly", () => {
    tools.forEach(tool => {
      const schema = tool.schema as any;
      
      // All schemas should be objects
      expect(schema.type).toBe("object");
      
      // Should have properties defined
      expect(schema).toHaveProperty("properties");
      expect(typeof schema.properties).toBe("object");
      
      // If there are required fields, they should exist in properties
      if (schema.required && Array.isArray(schema.required)) {
        schema.required.forEach((requiredField: string) => {
          expect(schema.properties).toHaveProperty(requiredField);
        });
      }
    });
  });

  test("should have proper tool descriptions", () => {
    tools.forEach(tool => {
      // Descriptions should be meaningful
      expect(tool.description.length).toBeGreaterThan(20);
      
      // Should not be generic
      expect(tool.description).not.toContain("TODO");
      expect(tool.description).not.toContain("Implement");
      
      // Should describe what the tool does
      expect(tool.description).toMatch(/^(Muestra|Registra|Actualiza|Incorpora|Cambia|Lista|Une|Agrega|Restablece|Administra|Guarda|Descarga|Crea)/);
    });
  });
});