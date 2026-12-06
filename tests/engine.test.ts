import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelAdapter, ModelDelta, Tool } from "../packages/core/src/contracts.ts";
import { compactMessages, runTurn } from "../packages/core/src/engine.ts";
import { Journal } from "../packages/core/src/journal.ts";
import { delegationTool } from "../packages/core/src/delegation.ts";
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

test("A-01/A-02: Build ejecuta directamente, correlaciona y comprueba el cambio", async () => {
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
        yield { type: "call", call: { id: "edit", name: "edit", args: {} } };
      } else if (step === 2) {
        expect(last).toMatchObject({ role: "tool", callId: "edit", result: { ok: true } });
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
    const result = await runTurn(journal, { sessionId, profileId: "fixture", root: ".", adapter: backend, tools, goal });
    expect(result.status).toBe("achieved");
    expect(executed).toEqual(["edit", "verify"]);
    expect(journal.report(sessionId).map((row) => row.state)).toEqual(["succeeded", "succeeded", "succeeded"]);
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
    const result = await runTurn(journal, { sessionId, profileId: "fixture", root: ".", adapter: backend, tools: [tool], goal });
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
    const result = await runTurn(journal, { sessionId, profileId: "fixture", root: ".", adapter: backend, tools: [] });
    expect(result.status).toBe("blocked");
    expect(journal.report(sessionId)[0]?.state).toBe("outcome_unknown");
    expect(journal.messages(sessionId).at(-1)).toMatchObject({ role: "tool", callId: "write" });
    expect(journal.events(sessionId).map((event) => event.type)).toContain("turn.interrupted");
  });
});

test("RC-14: compactación conserva el grupo completo de llamada y resultado", () => {
  const call = { id: "one", name: "read", args: {} };
  const messages: Parameters<typeof compactMessages>[0] = [
    { role: "user", text: "Long prior context" },
    { role: "assistant", text: "", calls: [call] },
    { role: "tool", callId: call.id, name: call.name, result: { ok: true, output: "Evidence" } },
  ];
  expect(compactMessages(messages, 1)).toEqual(messages.slice(1));
});

test("Plan conserva la sesión al cambiar modelo y no anuncia ni ejecuta herramientas", async () => {
  await withJournal(async (journal, sessionId) => {
    const first = journal.begin(sessionId, "old-model", goal);
    journal.transition(first.turnId, "running", "turn.started");
    journal.assistant(first.turnId, { role: "assistant", text: "Contexto existente", native: { providerPrivateField: "opaque" } }, []);
    journal.transition(first.turnId, "completed", "turn.finished");
    const backend = adapter(async function* (messages, tools) {
      expect(tools).toEqual([]);
      expect(messages).toContainEqual({ role: "assistant", text: "Contexto existente" });
      yield { type: "text", text: "Una propuesta de planificación" };
      yield { type: "end", reason: "stop" };
    });
    const result = await runTurn(journal, { sessionId, profileId: "new-model", mode: "plan", root: ".", adapter: backend,
      tools: [{ name: "write", description: "write", schema: { type: "object" }, effect: "write", async run() { throw new Error("Plan no ejecuta"); } }],
      goal: { objective: "Planifica el siguiente paso", criteria: [] } });
    expect(result.summary).toBe("Una propuesta de planificación");
    expect(journal.session(sessionId).profile_id).toBe("new-model");
    expect(journal.report(sessionId)).toEqual([]);
  });
});

test("Orquestador presenta cada rol, usa la elección del usuario y respeta dependencias", async () => {
  const observed: string[] = [];
  const tool = delegationTool(async (task) => {
    observed.push("elegir:" + task.role);
    return task.role === "Análisis" ? "modelo-a" : "modelo-b";
  }, async (task, model) => {
    observed.push("ejecutar:" + task.id + ":" + model);
    return { status: "achieved", summary: task.objective, evidence: [] };
  });
  const result = await tool.run({ tasks: [
    { id: "a", role: "Análisis", objective: "Revisar", mode: "read", dependsOn: [] },
    { id: "b", role: "Implementación", objective: "Aplicar", mode: "write", dependsOn: ["a"] },
  ] }, { root: ".", sessionId: "parent", signal: new AbortController().signal, checkpoint() {} });
  expect(result.ok).toBe(true);
  expect(observed).toEqual(["elegir:Análisis", "elegir:Implementación", "ejecutar:a:modelo-a", "ejecutar:b:modelo-b"]);
});
