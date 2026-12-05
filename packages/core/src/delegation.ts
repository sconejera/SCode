import { isObject, type JsonObject, type Outcome, type Tool } from "./contracts.ts";

interface Assignment {
  id: string;
  profile: string;
  objective: string;
  dependsOn: string[];
  mode: "read" | "write";
  skill?: string;
}
interface AssignmentResult { id: string; sessionId?: string; status: Outcome["status"]; summary: string; evidence: string[] }

export function delegationTool(
  allowedProfiles: readonly string[],
  run: (assignment: Assignment, signal: AbortSignal) => Promise<Omit<AssignmentResult, "id">>,
): Tool {
  return {
    name: "delegate_tasks",
    description: "Launch independent agents with scoped profiles. Dependencies must finish successfully. Write tasks are exclusive.",
    effect: "delegate",
    schema: {
      type: "object", required: ["tasks"], additionalProperties: false, properties: {
        tasks: { type: "array", minItems: 1, maxItems: 12, items: {
          type: "object", additionalProperties: false, required: ["id", "profile", "objective", "mode", "dependsOn"],
          properties: {
            id: { type: "string", minLength: 1, maxLength: 60 },
            profile: { enum: [...allowedProfiles] },
            objective: { type: "string", minLength: 1, maxLength: 4000 },
            mode: { enum: ["read", "write"] },
            skill: { type: "string", maxLength: 128 },
            dependsOn: { type: "array", maxItems: 12, items: { type: "string" } },
          },
        } },
      },
    },
    async run(args, { signal }) {
      if (!Array.isArray(args.tasks) || args.tasks.length < 1 || args.tasks.length > 12) throw new Error("Tareas inválidas.");
      const tasks = args.tasks.map((value): Assignment => {
        if (!isObject(value) || typeof value.id !== "string" || typeof value.profile !== "string"
          || !allowedProfiles.includes(value.profile) || typeof value.objective !== "string"
          || (value.mode !== "read" && value.mode !== "write") || !Array.isArray(value.dependsOn)
          || value.dependsOn.some((dep) => typeof dep !== "string")) throw new Error("Asignación inválida.");
        return { id: value.id, profile: value.profile, objective: value.objective, dependsOn: value.dependsOn as string[], mode: value.mode,
          ...(typeof value.skill === "string" ? { skill: value.skill } : {}) };
      });
      const graph = new Map(tasks.map((task) => [task.id, task]));
      const visited = new Set<string>();
      const stack = new Set<string>();
      const visit = (id: string) => {
        if (visited.has(id)) return;
        if (stack.has(id)) throw new Error("Ciclo de dependencias.");
        const task = graph.get(id);
        if (!task) throw new Error("Dependencia inexistente.");
        stack.add(id);
        for (const dependency of task.dependsOn) visit(dependency);
        stack.delete(id);
        visited.add(id);
      };
      if (graph.size !== tasks.length) throw new Error("Identificadores de tarea duplicados.");
      for (const id of graph.keys()) visit(id);

      const outcomes = new Map<string, AssignmentResult>();
      while (outcomes.size < graph.size) {
        signal.throwIfAborted();
        const ready = tasks.filter((task) => !outcomes.has(task.id) && task.dependsOn.every((id) => outcomes.has(id)));
        for (const task of ready) {
          if (task.dependsOn.some((id) => outcomes.get(id)?.status !== "achieved")) {
            outcomes.set(task.id, { id: task.id, status: "blocked", summary: "Una dependencia no alcanzó su objetivo.", evidence: [] });
          }
        }
        const runnable = ready.filter((task) => !outcomes.has(task.id));
        const first = runnable[0];
        const next = first?.mode === "write" ? [first] : runnable.filter((task) => task.mode === "read").slice(0, 3);
        await Promise.all(next.map(async (task) => {
          try { outcomes.set(task.id, { id: task.id, ...await run(task, signal) }); }
          catch (error) {
            outcomes.set(task.id, { id: task.id, status: signal.aborted ? "cancelled" : "blocked",
              summary: error instanceof Error ? error.message : String(error), evidence: [] });
          }
        }));
      }
      const results: JsonObject[] = tasks.map((task) => {
        const result = outcomes.get(task.id)!;
        return { id: result.id, sessionId: result.sessionId ?? null, status: result.status, summary: result.summary, evidence: result.evidence };
      });
      return { ok: tasks.every((task) => outcomes.get(task.id)?.status === "achieved"), output: results };
    },
  };
}
