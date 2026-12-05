import { isObject, type JsonObject, type Outcome, type Tool } from "./contracts.ts";

interface Assignment {
  id: string;
  profile: string;
  objective: string;
  dependsOn: string[];
  mode: "read" | "write";
  skill?: string;
  // Campos adicionales para cumplir con el contrato multiagente
  worktree?: string;
  lockPaths?: string[];
}
interface AssignmentResult { 
  id: string; 
  sessionId?: string; 
  status: Outcome["status"]; 
  summary: string; 
  evidence: string[];
  // Campos adicionales para integración de diffs
  diff?: string;
  worktree?: string;
}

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
            worktree: { type: "string", maxLength: 256 },
            lockPaths: { type: "array", items: { type: "string" } },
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
        return { 
          id: value.id, 
          profile: value.profile, 
          objective: value.objective, 
          dependsOn: value.dependsOn as string[], 
          mode: value.mode,
          ...(typeof value.skill === "string" ? { skill: value.skill } : {}),
          ...(typeof value.worktree === "string" ? { worktree: value.worktree } : {}),
          ...(Array.isArray(value.lockPaths) ? { lockPaths: value.lockPaths } : {})
        };
      });
      
      // Validación exhaustiva de dependencias cíclicas
      const graph = new Map(tasks.map((task) => [task.id, task]));
      const visited = new Set<string>();
      const recursionStack = new Set<string>();
      
      // Función recursiva para detección de ciclos usando DFS
      const detectCycle = (id: string): boolean => {
        // Si ya está completamente visitado, no hay ciclo
        if (visited.has(id)) return false;
        
        // Si está en la pila de recursión, hay ciclo
        if (recursionStack.has(id)) return true;
        
        // Obtener la tarea
        const task = graph.get(id);
        if (!task) throw new Error(`Dependencia inexistente: ${id}`);
        
        // Marcar como en proceso de exploración
        recursionStack.add(id);
        
        // Revisar todas las dependencias
        for (const dependency of task.dependsOn) {
          if (detectCycle(dependency)) return true;
        }
        
        // Marcar como completamente visitado
        recursionStack.delete(id);
        visited.add(id);
        return false;
      };
      
      // Verificar ciclos desde cada nodo no visitado
      if (graph.size !== tasks.length) throw new Error("Identificadores de tarea duplicados.");
      for (const id of graph.keys()) {
        if (!visited.has(id) && detectCycle(id)) {
          throw new Error(`Ciclo de dependencias detectado: ${id}`);
        }
      }

      // Verificación de locks para tareas de escritura concurrentes
      const writeTasks = tasks.filter(task => task.mode === "write");
      const lockConflicts = writeTasks.flatMap(task1 => 
        writeTasks.filter(task2 => 
          task1 !== task2 && 
          task1.lockPaths && 
          task2.lockPaths &&
          task1.lockPaths.some(path1 => task2.lockPaths!.includes(path1))
        )
      );
      
      if (lockConflicts.length > 0) {
        throw new Error("Conflictos de locks detectados entre tareas de escritura");
      }

      const outcomes = new Map<string, AssignmentResult>();
      // Contador para controlar concurrencia de tareas de lectura
      let activeReadTasks = 0;
      const MAX_READ_TASKS = 3;
      
      // Bandera para controlar exclusividad de tareas de escritura
      let writeTaskActive = false;
      
      while (outcomes.size < graph.size) {
        signal.throwIfAborted();
        const ready = tasks.filter((task) => !outcomes.has(task.id) && task.dependsOn.every((id) => outcomes.has(id)));
        
        // Verificación de dependencias bloqueadas
        for (const task of ready) {
          if (task.dependsOn.some((id) => {
            const depOutcome = outcomes.get(id);
            return depOutcome && depOutcome.status !== "achieved";
          })) {
            outcomes.set(task.id, { 
              id: task.id, 
              status: "blocked", 
              summary: "Una dependencia no alcanzó su objetivo.", 
              evidence: [] 
            });
          }
        }
        
        const runnable = ready.filter((task) => !outcomes.has(task.id));
        
        // Manejo mejorado de concurrencia: 
        // - Solo una tarea de escritura puede ejecutarse a la vez
        // - Hasta 3 tareas de lectura pueden ejecutarse simultáneamente
        const writeTasksReady = runnable.filter(task => task.mode === "write");
        const readTasksReady = runnable.filter(task => task.mode === "read" && activeReadTasks < MAX_READ_TASKS);
        
        // Seleccionar próxima tarea a ejecutar
        let nextTasks: Assignment[] = [];
        if (writeTasksReady.length > 0 && !writeTaskActive) {
          // Priorizar tareas de escritura si no hay ninguna activa
          nextTasks = [writeTasksReady[0]];
          writeTaskActive = true;
        } else if (!writeTaskActive) {
          // Ejecutar hasta 3 tareas de lectura simultáneamente
          const availableSlots = MAX_READ_TASKS - activeReadTasks;
          nextTasks = readTasksReady.slice(0, availableSlots);
          activeReadTasks += nextTasks.length;
        }
        // Si hay una tarea de escritura activa, esperamos a que termine
        
        // Ejecución con propagación de cancelación mejorada
        if (nextTasks.length > 0) {
          await Promise.all(nextTasks.map(async (task) => {
            // Crear un AbortController para esta tarea específica
            const taskAbortController = new AbortController();
            
            // Combinar señales: global y de tarea
            const combinedSignal = AbortSignal.any([signal, taskAbortController.signal]);
            
            try { 
              const result = await run(task, combinedSignal);
              outcomes.set(task.id, { id: task.id, ...result });
            }
            catch (error) {
              // Mejor manejo de errores y propagación de cancelación
              const status = combinedSignal.aborted ? "cancelled" : "failed";
              outcomes.set(task.id, { 
                id: task.id, 
                status,
                summary: error instanceof Error ? error.message : String(error), 
                evidence: [] 
              });
            } finally {
              // Liberar slots de concurrencia
              if (task.mode === "write") {
                writeTaskActive = false;
              } else {
                activeReadTasks = Math.max(0, activeReadTasks - 1);
              }
            }
          }));
        } else {
          // Pequeña espera para evitar bucle ocupado si no hay tareas disponibles
          await new Promise(resolve => setTimeout(resolve, 10));
        }
      }
      
      const results: JsonObject[] = tasks.map((task) => {
        const result = outcomes.get(task.id)!;
        return { 
          id: result.id, 
          sessionId: result.sessionId ?? null, 
          status: result.status, 
          summary: result.summary, 
          evidence: result.evidence,
          ...(result.diff ? { diff: result.diff } : {}),
          ...(result.worktree ? { worktree: result.worktree } : {})
        };
      });
      
      // Verificación de éxito: todas las tareas deben estar achieved
      const allAchieved = tasks.every((task) => outcomes.get(task.id)?.status === "achieved");
      
      return { 
        ok: allAchieved, 
        output: results 
      };
    },
  };
}
