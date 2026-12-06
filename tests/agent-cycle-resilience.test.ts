import { describe, it, expect, beforeEach } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Journal } from "../packages/core/src/journal.ts";
import { runTurn } from "../packages/core/src/engine.ts";
import { type Goal, type ModelAdapter, type ModelDelta, type ModelMessage, type Tool } from "../packages/core/src/contracts.ts";
import { openState } from "../packages/storage/src/workspaces.ts";

async function withJournal(action: (journal: Journal, sessionId: string, db: ReturnType<typeof openState>["db"]) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), "scode-engine-"));
  const work = join(root, "workspace");
  mkdirSync(work);
  const store = openState(join(root, "state"));
  try {
    const journal = new Journal(store.db);
    await action(journal, journal.create(store.register(work).id, "Test").id, store.db);
  } finally {
    store.close();
    rmSync(root, { recursive: true, force: true });
  }
}

describe("Agent Cycle Resilience", () => {
  it("should continue cycle after recoverable stream errors", async () => {
    await withJournal(async (journal, sessionId) => {
      // Create a mock adapter that throws errors occasionally
      let callCount = 0;
      const adapter: ModelAdapter = {
        async *stream(messages: readonly ModelMessage[], tools, signal) {
          callCount++;
          
          // Throw an error on the first call to simulate a recoverable error
          if (callCount === 1) {
            throw new Error("Simulated stream error");
          }
          
          // On subsequent calls, return normal response
          yield { type: "text", text: "I'm making progress" };
          yield { type: "end", reason: "stop" };
        }
      };
      
      // Mock tool that succeeds
      const tools: Tool[] = [{
        name: "test_tool",
        description: "A test tool",
        effect: "read",
        schema: { type: "object" },
        async run(args, context) {
          return { ok: true, output: "success" };
        }
      }];
      
      const goal: Goal = {
        objective: "Test objective",
        criteria: ["Criteria 1"]
      };
      
      // Run turn with our resilient implementation
      const outcome = await runTurn(journal, {
        sessionId,
        profileId: "test-profile",
        root: "/tmp",
        adapter,
        tools,
        goal,
        mode: "build"
      });
      
      // Should eventually succeed despite initial error
      expect(outcome.status).toBe("unverified"); // Will be unverified since we didn't call report_goal
      expect(callCount).toBeGreaterThan(1); // Should have retried after error
    });
  });

  it("should handle tool execution errors gracefully", async () => {
    await withJournal(async (journal, sessionId) => {
      // Create a mock adapter that calls a failing tool
      const adapter: ModelAdapter = {
        async *stream(messages: readonly ModelMessage[], tools, signal) {
          yield { type: "text", text: "Calling a tool" };
          yield { type: "call", call: { id: "1", name: "failing_tool", args: {} } };
          yield { type: "end", reason: "tools" };
        }
      };
      
      // Tool that fails
      const tools: Tool[] = [{
        name: "failing_tool",
        description: "A tool that fails",
        effect: "read",
        schema: { type: "object" },
        async run(args, context) {
          throw new Error("Tool intentionally failed");
        }
      }];
      
      const goal: Goal = {
        objective: "Test objective",
        criteria: ["Criteria 1"]
      };
      
      // Run turn
      const outcome = await runTurn(journal, {
        sessionId,
        profileId: "test-profile",
        root: "/tmp",
        adapter,
        tools,
        goal,
        mode: "build"
      });
      
      // Should handle the tool error gracefully
      expect(["partial", "blocked", "unverified", "failed"]).toContain(outcome.status);
      // The summary should contain information about the failure or repetition
      expect(outcome.summary).toMatch(/(Tool intentionally failed|modelo no aportó evidencia|repet|misma operación)/);
    });
  });

  it("should continue after delegation tool errors", async () => {
    await withJournal(async (journal, sessionId) => {
      const failingSelect = async () => {
        throw new Error("Model selection failed");
      };
      
      const successfulRun = async () => ({
        status: "achieved" as const,
        summary: "Task completed",
        evidence: []
      });
      
      // Import delegationTool directly
      const { delegationTool } = await import("../packages/core/src/delegation.ts");
      
      const delegation = delegationTool(failingSelect, successfulRun, ["test-profile"]);
      
      const adapter: ModelAdapter = {
        async *stream(messages: readonly ModelMessage[], tools, signal) {
          yield { type: "text", text: "Delegating tasks" };
          yield { 
            type: "call", 
            call: { 
              id: "1", 
              name: "delegate_tasks", 
              args: {
                tasks: [{
                  id: "task1",
                  role: "test role",
                  objective: "test objective",
                  mode: "read",
                  dependsOn: [],
                  profile: "test-profile"
                }]
              } 
            } 
          };
          yield { type: "end", reason: "tools" };
        }
      };
      
      const goal: Goal = {
        objective: "Test objective",
        criteria: ["Criteria 1"]
      };
      
      // Run turn
      const outcome = await runTurn(journal, {
        sessionId,
        profileId: "test-profile",
        root: "/tmp",
        adapter,
        tools: [delegation],
        goal,
        mode: "orchestrator"
      });
      
      // Should handle the delegation error gracefully
      expect(["partial", "blocked", "unverified"]).toContain(outcome.status);
    });
  });
});