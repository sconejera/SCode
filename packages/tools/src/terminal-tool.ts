import type { JsonObject, Tool } from "../../core/src/contracts.ts";
import { createTerminalTools } from "./terminal.ts";

const sessionId = { type: "string", minLength: 1, maxLength: 128 };

export function terminalTools(): Tool[] {
  const runtime = createTerminalTools();
  const terminal = runtime.tools[0]!;
  const fields = terminal.schema.properties as JsonObject;
  function entry(name: string, description: string, action: string, properties: JsonObject, required: string[] = []): Tool {
    return {
      name: "terminal_" + name, description, effect: "process",
      schema: { type: "object", properties, required, additionalProperties: false },
      run(args, context) {
        const { sessionId: id, shell, ...parameters } = args;
        return terminal.run({ ...parameters, action, ...(id === undefined ? {} : { id }), ...(shell === undefined ? {} : { program: shell }) }, context);
      },
    };
  }
  return [
    entry("create", "Crea una sesión de terminal PTY.", "open", {
      cols: fields.cols!, rows: fields.rows!, cwd: fields.cwd!, shell: fields.program!, env: fields.env!, timeoutMs: fields.timeoutMs!,
    }),
    entry("write", "Escribe en el terminal.", "send", { sessionId, data: fields.data! }, ["sessionId", "data"]),
    entry("resize", "Redimensiona el terminal.", "resize", { sessionId, cols: fields.cols!, rows: fields.rows! }, ["sessionId", "cols", "rows"]),
    entry("signal", "Interrumpe o termina el proceso del terminal.", "signal", { sessionId, signal: fields.signal! }, ["sessionId", "signal"]),
    entry("info", "Muestra el estado del terminal.", "info", { sessionId }, ["sessionId"]),
    entry("list", "Lista terminales de la sesión.", "list", {}),
    entry("close", "Cierra el terminal.", "close", { sessionId }, ["sessionId"]),
    entry("kill_tree", "Cancela el terminal y su árbol de procesos.", "close", { sessionId }, ["sessionId"]),
  ];
}
