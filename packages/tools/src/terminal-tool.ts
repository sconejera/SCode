import type { JsonObject, Json, Tool } from "../../core/src/contracts";
import { 
  createTerminal, 
  writeToTerminal, 
  resizeTerminal, 
  sendSignalToTerminal, 
  getTerminalInfo, 
  listTerminals, 
  closeTerminal, 
  killTerminalTree,
  type TerminalOptions,
  type ResizeOptions
} from "./terminal";
import { ServiceLocator } from "../../core/src/ServiceLocator";
import type { PermissionRequest } from "../../core/src/types";

function objectSchema(properties: JsonObject, required: string[] = []): JsonObject {
  return { type: "object", properties, required, additionalProperties: false };
}

const ok = (output: Json) => ({ ok: true, output });

// Schema helpers
const sessionIdSchema = { type: "string", minLength: 1, maxLength: 128 };
const textSchema = { type: "string", maxLength: 8192 };

export function terminalTools(): Tool[] {
  return [
    {
      name: "terminal_create",
      description: "Crea una nueva sesión de terminal PTY",
      effect: "process",
      schema: objectSchema({
        cols: { type: "integer", minimum: 10, maximum: 200 },
        rows: { type: "integer", minimum: 5, maximum: 100 },
        cwd: { type: "string", maxLength: 1024 },
        shell: { type: "string", maxLength: 1024 },
        env: { type: "object", additionalProperties: { type: "string" } },
        timeoutMs: { type: "integer", minimum: 1000, maximum: 300000 }
      }),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        // Check permissions for terminal creation using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para crear terminal en el directorio especificado.");
        }
        
        const options: TerminalOptions = {};
        if (typeof args.cols === "number") options.cols = args.cols;
        if (typeof args.rows === "number") options.rows = args.rows;
        if (typeof args.cwd === "string") options.cwd = args.cwd;
        if (typeof args.shell === "string") options.shell = args.shell;
        if (args.env && typeof args.env === "object" && !Array.isArray(args.env)) {
          options.env = args.env as Record<string, string>;
        }
        if (typeof args.timeoutMs === "number") options.timeoutMs = args.timeoutMs;
        
        const session = await createTerminal(options);
        const sessionInfo = {
          sessionId: session.id,
          cols: session.cols,
          rows: session.rows,
          cwd: session.cwd || null,
          shell: session.shell || null,
          createdAt: session.createdAt.toISOString()
        };

        return ok(sessionInfo as unknown as Json);
      },
    },
    {
      name: "terminal_write",
      description: "Escribe datos en una sesión de terminal",
      effect: "process",
      schema: objectSchema({
        sessionId: sessionIdSchema,
        data: textSchema
      }, ["sessionId", "data"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        if (typeof args.sessionId !== "string" || typeof args.data !== "string") {
          throw new Error("Se requieren sessionId y data");
        }
        
        // Check permissions for writing to terminal using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para escribir en terminal.");
        }
        
        await writeToTerminal(args.sessionId, args.data);
        return ok({ success: true });
      },
    },
    {
      name: "terminal_resize",
      description: "Redimensiona una sesión de terminal",
      effect: "process",
      schema: objectSchema({
        sessionId: sessionIdSchema,
        cols: { type: "integer", minimum: 10, maximum: 200 },
        rows: { type: "integer", minimum: 5, maximum: 100 }
      }, ["sessionId", "cols", "rows"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        if (typeof args.sessionId !== "string" || typeof args.cols !== "number" || typeof args.rows !== "number") {
          throw new Error("Se requieren sessionId, cols y rows");
        }
        
        // Check permissions for resizing terminal using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para redimensionar terminal.");
        }
        
        const options: ResizeOptions = {
          cols: args.cols,
          rows: args.rows
        };
        
        await resizeTerminal(args.sessionId, options);
        return ok({ success: true });
      },
    },
    {
      name: "terminal_signal",
      description: "Envía una señal a una sesión de terminal",
      effect: "process",
      schema: objectSchema({
        sessionId: sessionIdSchema,
        signal: { type: "string", minLength: 1, maxLength: 20 }
      }, ["sessionId", "signal"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        if (typeof args.sessionId !== "string" || typeof args.signal !== "string") {
          throw new Error("Se requieren sessionId y signal");
        }
        
        // Check permissions for sending signal to terminal using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para enviar señal a terminal.");
        }
        
        await sendSignalToTerminal(args.sessionId, args.signal);
        return ok({ success: true });
      },
    },
    {
      name: "terminal_info",
      description: "Obtiene información de una sesión de terminal",
      effect: "read",
      schema: objectSchema({
        sessionId: sessionIdSchema
      }, ["sessionId"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        if (typeof args.sessionId !== "string") {
          throw new Error("Se requiere sessionId");
        }
        
        // Check permissions for getting terminal info using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para obtener información de terminal.");
        }
        
        const info = await getTerminalInfo(args.sessionId);
        if (!info) {
          throw new Error(`Terminal session ${args.sessionId} not found`);
        }
        
        return ok({
          id: info.id,
          cols: info.cols,
          rows: info.rows,
          cwd: info.cwd || null,
          shell: info.shell || null,
          createdAt: info.createdAt.toISOString()
        });
      },
    },
    {
      name: "terminal_list",
      description: "Lista todas las sesiones de terminal activas",
      effect: "read",
      schema: objectSchema({}),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        // Check permissions for listing terminals using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para listar terminales.");
        }
        
        const terminals = await listTerminals();
        return ok(terminals.map(t => ({
          id: t.id,
          cols: t.cols,
          rows: t.rows,
          cwd: t.cwd || null,
          shell: t.shell || null,
          createdAt: t.createdAt.toISOString()
        })) as unknown as Json);
      },
    },
    {
      name: "terminal_close",
      description: "Cierra una sesión de terminal",
      effect: "process",
      schema: objectSchema({
        sessionId: sessionIdSchema
      }, ["sessionId"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        if (typeof args.sessionId !== "string") {
          throw new Error("Se requiere sessionId");
        }
        
        // Check permissions for closing terminal using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para cerrar terminal.");
        }
        
        await closeTerminal(args.sessionId);
        return ok({ success: true });
      },
    },
    {
      name: "terminal_kill_tree",
      description: "Mata todo el árbol de procesos de una sesión de terminal",
      effect: "process",
      schema: objectSchema({
        sessionId: sessionIdSchema
      }, ["sessionId"]),
      async run(args, context) {
        context.signal.throwIfAborted();
        
        if (typeof args.sessionId !== "string") {
          throw new Error("Se requiere sessionId");
        }
        
        // Check permissions for killing terminal tree using shared PermissionManager
        if (!hasPermission) {
          throw new Error("Permiso denegado para matar árbol de procesos de terminal.");
        }
        
        await killTerminalTree(args.sessionId);
        return ok({ success: true });
      },
    },
  ];
}

// Export terminalTools function for direct access
