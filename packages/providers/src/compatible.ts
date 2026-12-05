import type { JsonObject, ModelAdapter, ModelMessage, ToolCall, ToolSpec } from "../../core/src/contracts.ts";
import { ProviderError, record, type ProviderProfile } from "./profile.ts";
import { frames, index, items, object, send, string, toolCall, truncated, usage } from "./wire.ts";

export type Attachment = { mimeType: string; data: string; name?: string };
export const userAttachments = (message: ModelMessage): readonly Attachment[] => message.role === "user" ? message.attachments ?? [] : [];

export function checkedAttachment(attachment: Attachment, allowed: readonly string[]): Attachment {
  if (!allowed.includes(attachment.mimeType)) throw new ProviderError(`Formato de adjunto no admitido por el protocolo.`, "unsupported");
  if (attachment.data.length > 32_000_000 || !attachment.data || attachment.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(attachment.data)) {
    throw new ProviderError("Adjunto base64 inválido o demasiado grande.", "profile");
  }
  return attachment;
}

export const images = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const dataUrl = (attachment: Attachment): string => `data:${attachment.mimeType};base64,${attachment.data}`;
export const resultText = (message: Extract<ModelMessage, { role: "tool" }>): string => JSON.stringify(message.result);
export const functions = (tools: readonly ToolSpec[]): JsonObject[] => tools.map(({ name, description, schema }) => ({ name, description, parameters: schema }));

function compatibleMessages(messages: readonly ModelMessage[], protocol: ProviderProfile["protocol"]): JsonObject[] {
  const ollama = protocol === "ollama";
  return messages.map((message): JsonObject => {
    if (message.role === "tool") {
      return ollama ? { role: "tool", tool_name: message.name, content: resultText(message) }
        : { role: "tool", tool_call_id: message.callId, content: resultText(message) };
    }
    if (message.role === "assistant" && message.calls?.length) {
      const calls = message.calls.map((call, index): JsonObject => ollama
        ? { type: "function", function: { index, name: call.name, arguments: call.args } }
        : { id: call.id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } });
      return { role: "assistant", content: message.text || (ollama ? "" : null), tool_calls: calls };
    }
    const attachments = userAttachments(message);
    if (!attachments.length) return { role: message.role, content: message.text };
    if (ollama) return { role: "user", content: message.text, images: attachments.map((value) => checkedAttachment(value, images).data) };
    const content: JsonObject[] = [{ type: "text", text: message.text }];
    const allowed = protocol === "openai-chat" ? [...images, "application/pdf", "audio/mpeg", "audio/wav"] : images;
    for (const value of attachments) {
      const attachment = checkedAttachment(value, allowed);
      if (attachment.mimeType === "application/pdf") {
        content.push({ type: "file", file: { filename: attachment.name ?? "document.pdf", file_data: dataUrl(attachment) } });
      } else if (attachment.mimeType.startsWith("audio/")) {
        content.push({ type: "input_audio", input_audio: { format: attachment.mimeType === "audio/wav" ? "wav" : "mp3", data: attachment.data } });
      } else {
        content.push({ type: "image_url", image_url: { url: dataUrl(attachment) } });
      }
    }
    return { role: "user", content };
  });
}

export function chatAdapter(profile: ProviderProfile, secret: string | undefined): ModelAdapter {
  return { async *stream(messages, tools, signal) {
    const nim = profile.protocol === "nvidia-nim";
    const tokenLimit = profile.chatTokenLimit ?? (nim ? "max_tokens" : "max_completion_tokens");
    const response = await send(profile, secret, "chat/completions", signal, {
      model: profile.model, stream: true, messages: compatibleMessages(messages, profile.protocol),
      [tokenLimit]: profile.maxOutputTokens,
      ...((profile.chatUsage ?? !nim) ? { stream_options: { include_usage: true } } : {}),
      ...(tools.length ? { tools: functions(tools).map((fn) => ({ type: "function", function: fn })) } : {}),
    });
    const pending = new Map<number, { id: string; name: string; args: string }>();
    let reason: string | undefined;
    for await (const frame of frames(response, "sse")) {
      if (frame === "done") break;
      if (frame.error) throw new ProviderError("El proveedor interrumpió la generación.", "remote");
      const metrics = record(frame.usage);
      const measured = usage(metrics?.prompt_tokens, metrics?.completion_tokens);
      if (measured) yield measured;
      for (const raw of frame.choices === undefined ? [] : items(frame.choices)) {
        const choice = object(raw, "choice");
        if (choice.index !== 0) throw new ProviderError("El proveedor devolvió una opción no solicitada.", "protocol");
        if (typeof choice.finish_reason === "string" && choice.finish_reason) {
          if (reason) throw new ProviderError("El proveedor duplicó el cierre de una opción.", "protocol");
          reason = choice.finish_reason;
        }
        const delta = record(choice.delta);
        if (typeof delta?.content === "string" && delta.content) yield { type: "text", text: delta.content };
        for (const part of delta?.tool_calls === undefined ? [] : items(delta.tool_calls)) {
          const chunk = object(part, "tool delta");
          const position = index(chunk.index);
          const state = pending.get(position) ?? { id: "", name: "", args: "" };
          const fn = record(chunk.function);
          if (typeof chunk.id === "string" && chunk.id !== state.id) state.id += chunk.id;
          if (typeof fn?.name === "string" && fn.name !== state.name) state.name += fn.name;
          if (typeof fn?.arguments === "string") state.args += fn.arguments;
          if (state.args.length > 2_000_000) throw new ProviderError("Argumentos de herramientas demasiado grandes.", "protocol");
          pending.set(position, state);
        }
      }
    }
    if (!reason) return truncated();
    if (reason === "tool_calls") {
      if (!pending.size) return truncated();
      const calls = [...pending.entries()].sort(([left], [right]) => left - right)
        .map(([, { id, name, args }]) => toolCall(id, name, args));
      for (const call of calls) yield { type: "call", call };
      yield { type: "end", reason: "tools" };
    } else if (["length", "content_filter"].includes(reason)) {
      yield { type: "end", reason: "limit" };
    } else if (reason === "stop" && !pending.size) {
      yield { type: "end", reason: "stop" };
    } else return truncated();
  } };
}

export function ollamaAdapter(profile: ProviderProfile, secret: string | undefined): ModelAdapter {
  return { async *stream(messages, tools, signal) {
    const response = await send(profile, secret, "api/chat", signal, {
      model: profile.model, stream: true, messages: compatibleMessages(messages, "ollama"),
      options: { num_predict: profile.maxOutputTokens, ...(profile.contextTokens ? { num_ctx: profile.contextTokens } : {}) },
      ...(tools.length ? { tools: functions(tools).map((fn) => ({ type: "function", function: fn })) } : {}),
    });
    const calls: ToolCall[] = [];
    for await (const frame of frames(response, "ndjson")) {
      if (frame === "done") return truncated();
      if (frame.error) throw new ProviderError("Ollama interrumpió la generación.", "remote");
      const message = record(frame.message);
      if (typeof message?.content === "string" && message.content) yield { type: "text", text: message.content };
      for (const raw of message?.tool_calls === undefined ? [] : items(message.tool_calls)) {
        const entry = object(raw, "llamada Ollama");
        const fn = object(entry.function, "función Ollama");
        calls.push(toolCall(entry.id ?? `ollama-${crypto.randomUUID()}`, string(fn.name), fn.arguments));
      }
      if (frame.done === true) {
        const measured = usage(frame.prompt_eval_count, frame.eval_count);
        if (measured) yield measured;
        const limited = frame.done_reason === "length";
        if (!limited) for (const call of calls) yield { type: "call", call };
        yield { type: "end", reason: limited ? "limit" : calls.length ? "tools" : "stop" };
        return;
      }
    }
    return truncated();
  } };
}
