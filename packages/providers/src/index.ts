import type { ModelAdapter, ModelDelta, ModelMessage, ToolSpec } from "../../core/src/contracts.ts";
import { anthropicAdapter } from "./anthropic.ts";
import { chatAdapter, ollamaAdapter } from "./compatible.ts";
import { geminiAdapter } from "./gemini.ts";
import { evidence, ProviderError, record, validateProfile, type ProviderProfile } from "./profile.ts";
import { responsesAdapter } from "./responses.ts";
import { bedrockAdapter, listBedrockModels } from "./bedrock.ts";
import { readJson, send } from "./wire.ts";

export * from "./profile.ts";

export function createAdapter(input: ProviderProfile, secret?: string): ModelAdapter {
  const profile = validateProfile(input);
  switch (profile.protocol) {
    case "openai-chat":
    case "nvidia-nim": return chatAdapter(profile, secret);
    case "openai-responses": return responsesAdapter(profile, secret);
    case "anthropic": return anthropicAdapter(profile, secret);
    case "gemini": return geminiAdapter(profile, secret);
    case "ollama": return ollamaAdapter(profile, secret);
    case "bedrock": return bedrockAdapter(profile, secret);
  }
}

export async function listModels(input: Pick<ProviderProfile, "id" | "protocol" | "endpoint" | "credential">, secret: string | undefined, signal: AbortSignal) {
  // Special handling for Bedrock protocol
  if (input.protocol === "bedrock") {
    const profile = validateProfile({ ...input, model: "placeholder", maxOutputTokens: 1, contextTokens: undefined });
    return await listBedrockModels(profile, secret, signal);
  }

  const profile = validateProfile({ ...input, model: "catalog", maxOutputTokens: 1, contextTokens: undefined });
  const models = new Map<string, { id: string; label: string }>();
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const gemini = profile.protocol === "gemini";
    const ollama = profile.protocol === "ollama";
    const suffix = cursor ? (gemini ? `?pageToken=${encodeURIComponent(cursor)}` : `?after_id=${encodeURIComponent(cursor)}`) : "";
    const payload = await readJson(await send(profile, secret, ollama ? "api/tags" : `models${suffix}`, signal));
    const list = gemini || ollama ? payload.models : payload.data;
    if (!Array.isArray(list) && !((gemini || ollama) && list === undefined)) {
      throw new ProviderError("Catálogo de modelos inválido.", "protocol");
    }
    for (const entry of list ?? []) {
      const row = record(entry);
      const id = gemini ? row?.name : ollama ? row?.model ?? row?.name : row?.id;
      if (typeof id !== "string" || !id.trim() || id.length > 2048 || /[\x00-\x1f\x7f]/.test(id)) continue;
      models.set(id, { id, label: typeof row?.display_name === "string" ? row.display_name : typeof row?.displayName === "string" ? row.displayName : id });
    }
    const next = gemini ? payload.nextPageToken : profile.protocol === "anthropic" && payload.has_more === true ? payload.last_id : undefined;
    if (typeof next !== "string" || !next || next === cursor) break;
    cursor = next;
  }
  return [...models.values()];
}

async function collect(adapter: ModelAdapter, messages: readonly ModelMessage[], tools: readonly ToolSpec[], signal: AbortSignal) {
  const calls: Extract<ModelDelta, { type: "call" }>["call"][] = [];
  let text = "";
  let end: Extract<ModelDelta, { type: "end" }> | undefined;
  for await (const event of adapter.stream(messages, tools, signal)) {
    if (event.type === "text") text += event.text;
    else if (event.type === "call") calls.push(event.call);
    else if (event.type === "end") end = event;
  }
  return { calls, text, end };
}

export async function probeTools(profile: ProviderProfile, secret: string | undefined, signal: AbortSignal) {
  const tools: ToolSpec[] = [{
    name: "scode_probe", description: "Returns a randomly generated test value.",
    schema: { type: "object", properties: {}, additionalProperties: false },
  }];
  const messages: ModelMessage[] = [{ role: "user", text: "Call scode_probe exactly once with no arguments. Then answer with its returned value verbatim." }];
  try {
    const adapter = createAdapter(profile, secret);
    const first = await collect(adapter, messages, tools, signal);
    const call = first.calls[0];
    if (first.end?.reason !== "tools" || first.calls.length !== 1 || !call || call.name !== "scode_probe" || Object.keys(call.args).length) {
      return evidence(profile, "indeterminate", "Sonda sin llamada estructurada válida.");
    }
    const nonce = crypto.randomUUID();
    messages.push({ role: "assistant", text: first.text, calls: [call], native: first.end.native },
      { role: "tool", callId: call.id, name: call.name, result: { ok: true, output: nonce } });
    const second = await collect(adapter, messages, tools, signal);
    return second.end?.reason === "stop" && !second.calls.length && second.text.includes(nonce)
      ? evidence(profile, "observed", "Sonda estructurada de ida y vuelta.")
      : evidence(profile, "indeterminate", "El proveedor no confirmó el retorno de la herramienta.");
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ProviderError) {
      const status = error.kind === "access" ? "blocked" : error.kind === "unsupported" ? "unsupported" : "indeterminate";
      return evidence(profile, status, error.message);
    }
    return evidence(profile, "indeterminate", "La sonda interrumpió su flujo antes de confirmar la capacidad.");
  }
}
