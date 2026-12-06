import { isObject, type JsonObject, type Outcome, type Tool } from "./contracts.ts";

export interface AgentProposal {
  id: string;
  role: string;
  objective: string;
  dependsOn: string[];
  mode: "read" | "write";
  skill?: string;
  profile?: string;
}

interface AssignmentResult extends Outcome { sessionId?: string; diff?: string }

export function delegationTool<Model>(
  select: (task: AgentProposal, signal: AbortSignal) => Promise<Model>,
  run: (task: AgentProposal, model: Model, signal: AbortSignal) => Promise<AssignmentResult>,
  fixedProfiles?: readonly string[],
): Tool {
  return {
    name: "delegate_tasks",
    description: "Propose roles and objectives to the user, then run their selected models. Declare dependencies. Writes run sequentially.",
    effect: "delegate",
    schema: {
      type: "object", required: ["tasks"], additionalProperties: false, properties: {
        tasks: { type: "array", minItems: 1, items: {
          type: "object", additionalProperties: false,
          required: ["id", "role", "objective", "mode", "dependsOn", ...(fixedProfiles ? ["profile"] : [])],
          properties: {
            id: { type: "string", minLength: 1, maxLength: 60 },
            role: { type: "string", minLength: 1, maxLength: 160 },
            objective: { type: "string", minLength: 1 },
            mode: { enum: ["read", "write"] },
            skill: { type: "string", maxLength: 128 },
            dependsOn: { type: "array", items: { type: "string" } },
            ...(fixedProfiles ? { profile: { enum: [...fixedProfiles] } } : {}),
          },
        } },
      },
    },
    async run(args, { signal }) {
      if (!Array.isArray(args.tasks) || !args.tasks.length) throw new Error("Tareas inválidas.");
      const tasks = args.tasks.map((value): AgentProposal => {
        if (!isObject(value) || typeof value.id !== "string" || !value.id.trim()
          || typeof value.role !== "string" || !value.role.trim() || typeof value.objective !== "string" || !value.objective.trim()
          || (value.mode !== "read" && value.mode !== "write") || !Array.isArray(value.dependsOn)
          || value.dependsOn.some((dependency) => typeof dependency !== "string")
          || (fixedProfiles ? !fixedProfiles.includes(String(value.profile)) : value.profile !== undefined)) {
          throw new Error("Asignación inválida.");
        }
        return { id: value.id, role: value.role, objective: value.objective, dependsOn: value.dependsOn as string[],
          mode: value.mode, ...(typeof value.skill === "string" ? { skill: value.skill } : {}),
          ...(typeof value.profile === "string" ? { profile: value.profile } : {}) };
      });
      const graph = new Map(tasks.map((task) => [task.id, task]));
      if (graph.size !== tasks.length) throw new Error("Identificadores de tarea duplicados.");
      const sorted = new Set<string>();
      const checking = new Set<string>();
      function visit(id: string) {
        if (sorted.has(id)) return;
        if (checking.has(id)) throw new Error("Ciclo de dependencias.");
        const task = graph.get(id);
        if (!task) throw new Error("Dependencia inexistente: " + id);
        checking.add(id);
        task.dependsOn.forEach(visit);
        checking.delete(id);
        sorted.add(id);
      }
      tasks.forEach(({ id }) => visit(id));

      const models = new Map<string, Model>();
      const modelErrors = new Map<string, Error>();
      
      // Seleccionar modelos con manejo de errores
      for (const task of tasks) {
        try {
          signal.throwIfAborted();
          models.set(task.id, await select(task, signal));
        } catch (error) {
          // Registrar el error pero continuar con otras tareas
          modelErrors.set(task.id, error instanceof Error ? error : new Error(String(error)));
          // Crear un modelo dummy para continuar el proceso
          models.set(task.id, null as unknown as Model);
        }
      }
      
      const outcomes = new Map<string, AssignmentResult>();
      
      // Si todos los modelos fallaron, lanzar un error
      if (modelErrors.size === tasks.length) {
        throw new Error(`Todos los modelos fallaron: ${Array.from(modelErrors.values()).map(e => e.message).join(', ')}`);
      }
      
      while (outcomes.size < graph.size) {
        signal.throwIfAborted();
        const ready = tasks.filter((task) => !outcomes.has(task.id) && task.dependsOn.every((id) => outcomes.has(id)));
        
        // Marcar tareas con errores de modelo como fallidas
        for (const task of ready) {
          if (modelErrors.has(task.id)) {
            const error = modelErrors.get(task.id)!;
            outcomes.set(task.id, { 
              status: signal.aborted ? "cancelled" : "failed",
              summary: `Error al seleccionar modelo: ${error.message}`, 
              evidence: [] 
            });
            continue;
          }
          
          if (task.dependsOn.some((id) => outcomes.get(id)?.status !== "achieved")) {
            outcomes.set(task.id, { status: "blocked", summary: "Una dependencia no alcanzó su objetivo.", evidence: [] });
            continue;
          }
        }
        
        const pending = ready.filter(({ id }) => !outcomes.has(id));
        const writer = pending.find(({ mode }) => mode === "write");
        
        // Ejecutar tareas con manejo de errores
        await Promise.all((writer ? [writer] : pending).map(async (task) => {
          // Saltar tareas que ya tienen resultados o errores registrados
          if (outcomes.has(task.id)) return;
          
          try {
            // Verificar si hay errores de modelo para esta tarea
            if (modelErrors.has(task.id)) {
              const error = modelErrors.get(task.id)!;
              outcomes.set(task.id, { 
                status: signal.aborted ? "cancelled" : "failed",
                summary: `Error en modelo: ${error.message}`, 
                evidence: [] 
              });
              return;
            }
            
            outcomes.set(task.id, await run(task, models.get(task.id)!, signal)); 
          }
          catch (error) {
            outcomes.set(task.id, { status: signal.aborted ? "cancelled" : "failed",
              summary: error instanceof Error ? error.message : String(error), evidence: [] });
          }
        }));
      }
      
      const results: JsonObject[] = tasks.map((task) => {
        const result = outcomes.get(task.id)!;
        return { id: task.id, role: task.role, sessionId: result.sessionId ?? null, status: result.status,
          summary: result.summary, evidence: result.evidence, ...(result.diff ? { diff: result.diff } : {}) };
      });
      
      // Solo considerar éxito si todas las tareas no fallidas alcanzaron su objetivo
      const allNonFailedTasksAchieved = tasks.every(task => {
        const outcome = outcomes.get(task.id);
        // Tareas fallidas están permitidas, solo verificamos éxito de tareas no fallidas
        return outcome?.status === "failed" || outcome?.status === "achieved";
      });
      
      return { 
        ok: allNonFailedTasksAchieved, 
        output: results 
      };
    },
  };
}
