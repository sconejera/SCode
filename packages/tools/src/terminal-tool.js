"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.terminalTools = terminalTools;
const terminal_ts_1 = require("./terminal.ts");
function objectSchema(properties, required = []) {
    return { type: "object", properties, required, additionalProperties: false };
}
const ok = (output) => ({ ok: true, output });
// Schema helpers
const sessionIdSchema = { type: "string", minLength: 1, maxLength: 128 };
const textSchema = { type: "string", maxLength: 8192 };
function terminalTools() {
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
                const options = {};
                if (typeof args.cols === "number")
                    options.cols = args.cols;
                if (typeof args.rows === "number")
                    options.rows = args.rows;
                if (typeof args.cwd === "string")
                    options.cwd = args.cwd;
                if (typeof args.shell === "string")
                    options.shell = args.shell;
                if (args.env && typeof args.env === "object" && !Array.isArray(args.env)) {
                    options.env = args.env;
                }
                if (typeof args.timeoutMs === "number")
                    options.timeoutMs = args.timeoutMs;
                const session = await (0, terminal_ts_1.createTerminal)(options);
                return ok({
                    sessionId: session.id,
                    cols: session.cols,
                    rows: session.rows,
                    cwd: session.cwd,
                    shell: session.shell,
                    createdAt: session.createdAt.toISOString()
                });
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
                await (0, terminal_ts_1.writeToTerminal)(args.sessionId, args.data);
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
                const options = {
                    cols: args.cols,
                    rows: args.rows
                };
                await (0, terminal_ts_1.resizeTerminal)(args.sessionId, options);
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
                await (0, terminal_ts_1.sendSignalToTerminal)(args.sessionId, args.signal);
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
                const info = await (0, terminal_ts_1.getTerminalInfo)(args.sessionId);
                if (!info) {
                    throw new Error(`Terminal session ${args.sessionId} not found`);
                }
                return ok({
                    id: info.id,
                    cols: info.cols,
                    rows: info.rows,
                    cwd: info.cwd,
                    shell: info.shell,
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
                const terminals = await (0, terminal_ts_1.listTerminals)();
                return ok(terminals.map(t => ({
                    id: t.id,
                    cols: t.cols,
                    rows: t.rows,
                    cwd: t.cwd,
                    shell: t.shell,
                    createdAt: t.createdAt.toISOString()
                })));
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
                await (0, terminal_ts_1.closeTerminal)(args.sessionId);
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
                await (0, terminal_ts_1.killTerminalTree)(args.sessionId);
                return ok({ success: true });
            },
        },
    ];
}
