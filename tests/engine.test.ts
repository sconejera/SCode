import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelAdapter, ModelDelta, Tool } from "../packages/core/src/contracts.ts";
import { compact, runTurn } from "../packages/core/src/engine.ts";
import { Journal } from "../packages/core/src/journal.ts";
import { PermissionManager } from "../packages/core/src/PermissionManager.ts";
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

function adapter(respond: ModelAdapter["stream"]): ModelAdapter { return { stream: respond }; }
const goal = { objective: "Verificar el resultado de la operación", criteria: ["Comprobación posterior al cambio"] };

test("A-01/A-02: correlaciona resultados, deniega sin efecto y exige evidencia de comprobación", async () => {
  await withJournal(async (journal, sessionId) => {
    let step = 0;
    const executed: string[] = [];
    const tools: Tool[] = ["edit", "verify"].map((name) => ({
      name, description: name, effect: name === "edit" ? "write" : "read", schema: { type: "object" },
      async run() { executed.push(name); return { ok: true, output: { checked: true } }; },
    }));
    const backend = adapter(async function* (messages): AsyncIterable<ModelDelta> {
      const last = messages.at(-1);
      if (step++ === 0) {
        yield { type: "call", call: { id: "denied", name: "edit", args: {} } };
      } else if (step === 2) {
        expect(last).toMatchObject({ role: "tool", callId: "denied", result: { ok: false } });
        yield { type: "call", call: { id: "check", name: "verify", args: {} } };
      } else {
        expect(last).toMatchObject({ role: "tool", callId: "check", result: { ok: true } });
        const evidence = journal.report(sessionId).find((row) => row.provider_call_id === "check")!;
        yield { type: "call", call: { id: "goal", name: "report_goal", args: {
          status: "achieved", summary: "Comprobación registrada", evidence: [evidence.id],
        } } };
      }
      yield { type: "end", reason: "tools" };
    });
    const result = await runTurn(journal, { sessionId, profileId: "fixture", root: ".", adapter: backend, tools, goal,
      permissionManager: new PermissionManager([{ effect: "allow", pattern: "read" }, { effect: "deny", pattern: "write" }]) });
    expect(result.status).toBe("achieved");
    expect(executed).toEqual(["verify"]);
    expect(journal.report(sessionId).map((row) => row.state)).toEqual(["denied", "succeeded", "succeeded"]);
  });
});

test("RC-01/02: salida incompleta no ejecuta herramientas", async () => {
  await withJournal(async (journal, sessionId) => {
    let executed = false;
    const tool: Tool = {
      name: "edit", description: "edit", effect: "write", schema: { type: "object" },
      async run() { executed = true; return { ok: true, output: null }; },
    };
    const backend = adapter(async function* () {
      yield { type: "call", call: { id: "incomplete", name: "edit", args: {} } };
    });
    const result = await runTurn(journal, { sessionId, profileId: "fixture", root: ".", adapter: backend, tools: [tool], goal,
      permissionManager: new PermissionManager([{ effect: "allow", pattern: "*" }]) });
    expect(result.status).toBe("blocked");
    expect(executed).toBe(false);
    expect(journal.report(sessionId)).toEqual([]);
  });
});

test("RC-04/06/12: recupera una concesión vencida, preserva correlación y bloquea replay", async () => {
  await withJournal(async (journal, sessionId, db) => {
    const { turnId } = journal.begin(sessionId, "fixture", goal);
    journal.transition(turnId, "running", "turn.started");
    expect(() => journal.begin(sessionId, "fixture")).toThrow("otro turno activo");
    const call = { id: "write", name: "edit", args: { path: "file" } };
    const [effect] = journal.assistant(turnId, { role: "assistant", text: "", calls: [call] }, ["write"]);
    journal.toolState(turnId, effect!.id, "executing", "tool.started");
    db.query("UPDATE turn SET lease_until=0 WHERE id=?").run(turnId);
    const backend = adapter(async function* () { throw new Error("No debe contactar el proveedor"); });
    const result = await runTurn(journal, { sessionId, profileId: "fixture", root: ".", adapter: backend, tools: [],
      permissionManager: new PermissionManager([{ effect: "deny", pattern: "*" }]) });
    expect(result.status).toBe("blocked");
    expect(journal.report(sessionId)[0]?.state).toBe("outcome_unknown");
    expect(journal.messages(sessionId).at(-1)).toMatchObject({ role: "tool", callId: "write" });
    expect(journal.events(sessionId).map((event) => event.type)).toContain("turn.interrupted");
  });
});

test("RC-14: compactación conserva el grupo completo de llamada y resultado", () => {
  const call = { id: "one", name: "read", args: {} };
  const messages: Parameters<typeof compact>[0] = [
    { role: "user", text: "Long prior context" },
    { role: "assistant", text: "", calls: [call] },
    { role: "tool", callId: call.id, name: call.name, result: { ok: true, output: "Evidence" } },
  ];
  expect(compact(messages, 1)).toEqual(messages.slice(1));
});
