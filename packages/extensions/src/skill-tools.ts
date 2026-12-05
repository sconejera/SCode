import type { Tool } from "../../core/src/contracts.ts";
import type { SkillLibrary } from "./skills.ts";

export function skillTools(library: SkillLibrary, files: () => readonly string[] = () => []): Tool[] {
  return [
    {
      name: "skills_list", description: "Enumera la guía de skills automáticas disponibles para la tarea.", effect: "read",
      schema: { type: "object", properties: {}, additionalProperties: false },
      async run() {
        return { ok: true, output: library.catalog(files()).filter((skill) => skill.automatic && !["off", "user-invocable-only"].includes(skill.visibility)).map((skill) => ({
          id: skill.id, description: skill.visibility === "name-only" ? "" : skill.description,
          scope: skill.scope, context: skill.context, paths: skill.paths,
        })) };
      },
    },
    {
      name: "skill_invoke", description: "Carga instrucciones de una skill automática y sus referencias. Devuelve metadatos de delegación cuando requiere contexto propio.", effect: "read",
      schema: { type: "object", properties: { id: { type: "string", maxLength: 128 }, arguments: { type: "string", maxLength: 4096 } }, required: ["id"], additionalProperties: false },
      async run(args, context) {
        if (typeof args.id !== "string") throw new Error("Falta el identificador de la skill.");
        const active = library.activate(args.id, typeof args.arguments === "string" ? args.arguments : "", { automatic: true, files: files(), sessionId: context.sessionId });
        return { ok: true, output: { id: active.skill.id, content: active.content, scope: active.skill.scope, context: active.skill.context, dynamicContext: active.dynamicContext,
          agent: active.skill.agent ?? null, model: active.skill.model ?? null } };
      },
    },
    {
      name: "skill_resource", description: "Lee un recurso textual relativo a una skill automática disponible.", effect: "read",
      schema: { type: "object", properties: { id: { type: "string", maxLength: 128 }, path: { type: "string", maxLength: 1024 } }, required: ["id", "path"], additionalProperties: false },
      async run(args) {
        if (typeof args.id !== "string" || typeof args.path !== "string") throw new Error("Faltan la skill o su ruta.");
        library.activate(args.id, "", { automatic: true, files: files() });
        const resource = library.resource(args.id, args.path, files());
        const text = new TextDecoder("utf-8", { fatal: true }).decode(resource.bytes);
        if (text.includes("\0")) throw new Error("El recurso es binario.");
        return { ok: true, output: { path: args.path, text } };
      },
    },
  ];
}
