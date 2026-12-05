import type { JsonObject, ModelAdapter, ModelMessage } from "../../core/src/contracts.ts";
import { checkedAttachment, functions, images, userAttachments } from "./compatible.ts";
import { ProviderError, record, type ProviderProfile } from "./profile.ts";
import { frames, items, object, send, toolCall, truncated, usage } from "./wire.ts";

const media = [...images, "image/heic", "image/heif", "application/pdf", "audio/mpeg", "audio/wav", "audio/ogg",
  "audio/flac", "audio/aac", "audio/aiff", "video/mp4", "video/quicktime", "video/webm", "video/mpeg", "video/x-msvideo"];

function render(messages: readonly ModelMessage[]) {
  const system: JsonObject[] = [];
  const contents: { role: "user" | "model"; parts: JsonObject[] }[] = [];
  const nativeIds = new Map<string, string>();
  function add(role: "user" | "model", parts: JsonObject[]) {
    if (!parts.length) return;
    const previous = contents.at(-1);
    if (previous?.role === role) previous.parts.push(...parts);
    else contents.push({ role, parts });
  }

  for (const message of messages) {
    if (message.role === "system") system.push({ text: message.text });
    else if (message.role === "tool") {
      const id = nativeIds.get(message.callId);
      add("user", [{ functionResponse: { name: message.name, response: { ok: message.result.ok, output: message.result.output }, ...(id ? { id } : {}) } }]);
    } else if (message.role === "assistant") {
      if (Array.isArray(message.native)) {
        const parts = message.native.map((entry) => object(entry, "parte previa de Gemini"));
        const calls = parts.map((part) => record(part.functionCall)).filter((call) => call !== undefined);
        for (const [index, call] of (message.calls ?? []).entries()) {
          const id = calls[index]?.id;
          if (typeof id === "string") nativeIds.set(call.id, id);
        }
        add("model", parts);
      } else {
        add("model", [
          ...(message.text ? [{ text: message.text }] : []),
          ...(message.calls ?? []).map((call) => ({ functionCall: { name: call.name, args: call.args } })),
        ]);
      }
    } else {
      add("user", [
        ...(message.text ? [{ text: message.text }] : []),
        ...userAttachments(message).map((value) => {
          const attachment = checkedAttachment(value, media);
          return { inlineData: { mimeType: attachment.mimeType, data: attachment.data } };
        }),
      ]);
    }
  }
  return { contents, ...(system.length ? { systemInstruction: { parts: system } } : {}) };
}

export function geminiAdapter(profile: ProviderProfile, secret: string | undefined): ModelAdapter {
  return { async *stream(messages, tools, signal) {
    const model = encodeURIComponent(profile.model.replace(/^models\//, ""));
    const response = await send(profile, secret, `models/${model}:streamGenerateContent?alt=sse`, signal, {
      ...render(messages), generationConfig: { candidateCount: 1, maxOutputTokens: profile.maxOutputTokens },
      ...(tools.length ? { tools: [{ functionDeclarations: functions(tools).map(({ parameters, ...fn }) => ({ ...fn, parametersJsonSchema: parameters! })) }] } : {}),
    });
    const native: JsonObject[] = [];
    let reason: string | undefined;
    let metrics: JsonObject | undefined;
    for await (const frame of frames(response, "sse")) {
      if (frame === "done") break;
      if (frame.error) throw new ProviderError("Gemini interrumpió la generación.", "remote");
      const candidates = frame.candidates === undefined ? [] : items(frame.candidates);
      if (candidates.length > 1) throw new ProviderError("Gemini devolvió una opción no solicitada.", "protocol");
      if (record(frame.promptFeedback)?.blockReason) reason = "SAFETY";
      for (const value of candidates) {
        const candidate = object(value, "candidato Gemini");
        if (typeof candidate.finishReason === "string") reason = candidate.finishReason;
        const content = record(candidate.content);
        for (const entry of content?.parts === undefined ? [] : items(content.parts)) {
          const part = object(entry, "parte Gemini");
          native.push(part);
          if (part.thought !== true && typeof part.text === "string" && part.text) yield { type: "text", text: part.text };
        }
      }
      metrics = record(frame.usageMetadata) ?? metrics;
    }
    if (!reason) return truncated();
    const outputTokens = typeof metrics?.candidatesTokenCount === "number"
      ? metrics.candidatesTokenCount + (Number(metrics.thoughtsTokenCount) || 0) : undefined;
    const measured = usage(metrics?.promptTokenCount, outputTokens);
    if (measured) yield measured;
    if (["MAX_TOKENS", "SAFETY", "RECITATION", "PROHIBITED_CONTENT", "SPII", "BLOCKLIST", "IMAGE_SAFETY"].includes(reason)) {
      yield { type: "end", reason: "limit" };
      return;
    }
    if (reason !== "STOP") return truncated();
    const calls = native.flatMap((part) => {
      if (part.functionCall === undefined) return [];
      const call = object(part.functionCall, "llamada Gemini");
      return [toolCall(call.id ?? `gemini-${crypto.randomUUID()}`, call.name, call.args ?? {})];
    });
    for (const call of calls) yield { type: "call", call };
    yield { type: "end", reason: calls.length ? "tools" : "stop", native };
  } };
}
