import type { JsonObject, ModelAdapter, ModelMessage } from "../../core/src/contracts.ts";
import { checkedAttachment, images, resultText, userAttachments } from "./compatible.ts";
import { ProviderError, record, type ProviderProfile } from "./profile.ts";
import { frames, index, object, send, toolCall, truncated, usage } from "./wire.ts";

type Message = { role: "user" | "assistant"; content: JsonObject[] };

function render(messages: readonly ModelMessage[]) {
  const system: string[] = [];
  const turns: Message[] = [];
  function add(role: Message["role"], content: JsonObject[]) {
    if (!content.length) return;
    const previous = turns.at(-1);
    if (previous?.role === role) previous.content.push(...content);
    else turns.push({ role, content });
  }

  for (const message of messages) {
    if (message.role === "system") system.push(message.text);
    else if (message.role === "tool") add("user", [{
      type: "tool_result", tool_use_id: message.callId, content: resultText(message), is_error: !message.result.ok,
    }]);
    else if (message.role === "assistant") {
      const content: JsonObject[] = Array.isArray(message.native)
        ? message.native.map((entry) => object(entry, "bloque previo de Anthropic"))
        : [
            ...(message.text ? [{ type: "text", text: message.text }] : []),
            ...(message.calls ?? []).map((call) => ({ type: "tool_use", id: call.id, name: call.name, input: call.args })),
          ];
      add("assistant", content);
    } else {
      const content: JsonObject[] = message.text ? [{ type: "text", text: message.text }] : [];
      for (const value of userAttachments(message)) {
        const attachment = checkedAttachment(value, [...images, "application/pdf"]);
        content.push({ type: attachment.mimeType === "application/pdf" ? "document" : "image",
          source: { type: "base64", media_type: attachment.mimeType, data: attachment.data } });
      }
      add("user", content);
    }
  }
  return { messages: turns, ...(system.length ? { system: system.join("\n\n") } : {}) };
}

export function anthropicAdapter(profile: ProviderProfile, secret: string | undefined): ModelAdapter {
  return { async *stream(messages, tools, signal) {
    const response = await send(profile, secret, "messages", signal, {
      model: profile.model, stream: true, max_tokens: profile.maxOutputTokens, ...render(messages),
      ...(tools.length ? { tools: tools.map(({ name, description, schema }) => ({ name, description, input_schema: schema })) } : {}),
    });
    const blocks = new Map<number, { block: JsonObject; args: string; closed: boolean }>();
    let inputTokens: number | undefined;
    let outputTokens: number | undefined;
    let reason: string | undefined;
    for await (const frame of frames(response, "sse")) {
      if (frame === "done") return truncated();
      if (frame.type === "error") throw new ProviderError("Anthropic interrumpió la generación.", "remote");
      if (frame.type === "message_start") {
        const metrics = record(record(frame.message)?.usage);
        if (typeof metrics?.input_tokens === "number") {
          inputTokens = metrics.input_tokens + (Number(metrics.cache_creation_input_tokens) || 0) + (Number(metrics.cache_read_input_tokens) || 0);
        }
        if (typeof metrics?.output_tokens === "number") outputTokens = metrics.output_tokens;
      } else if (frame.type === "content_block_start") {
        const position = index(frame.index);
        if (blocks.has(position)) throw new ProviderError("Bloque de Anthropic duplicado.", "protocol");
        const block = object(frame.content_block, "bloque Anthropic");
        blocks.set(position, { block, args: "", closed: false });
        if (block.type === "text" && typeof block.text === "string" && block.text) yield { type: "text", text: block.text };
      } else if (frame.type === "content_block_delta") {
        const state = blocks.get(index(frame.index));
        if (!state || state.closed) return truncated();
        const delta = object(frame.delta, "delta Anthropic");
        if (delta.type === "input_json_delta" && typeof delta.partial_json === "string") {
          state.args += delta.partial_json;
          if (state.args.length > 2_000_000) throw new ProviderError("Argumentos de Anthropic demasiado grandes.", "protocol");
        } else if (delta.type === "text_delta" && typeof delta.text === "string") {
          state.block.text = String(state.block.text ?? "") + delta.text;
          yield { type: "text", text: delta.text };
        } else if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
          state.block.thinking = String(state.block.thinking ?? "") + delta.thinking;
        } else if (delta.type === "signature_delta" && typeof delta.signature === "string") {
          state.block.signature = String(state.block.signature ?? "") + delta.signature;
        }
      } else if (frame.type === "content_block_stop") {
        const state = blocks.get(index(frame.index));
        if (!state || state.closed) return truncated();
        state.closed = true;
      } else if (frame.type === "message_delta") {
        const delta = record(frame.delta);
        const metrics = record(frame.usage);
        if (typeof metrics?.output_tokens === "number") outputTokens = metrics.output_tokens;
        if (typeof delta?.stop_reason === "string") reason = delta.stop_reason;
      } else if (frame.type === "message_stop") {
        if (!reason || [...blocks.values()].some(({ closed }) => !closed)) return truncated();
        const measured = usage(inputTokens, outputTokens);
        if (measured) yield measured;
        if (["max_tokens", "model_context_window_exceeded", "refusal"].includes(reason)) {
          yield { type: "end", reason: "limit" };
          return;
        }
        const states = [...blocks.entries()].sort(([left], [right]) => left - right).map(([, state]) => state);
        const calls = states.filter(({ block }) => block.type === "tool_use").map(({ block, args }) => {
          const call = toolCall(block.id, block.name, args || block.input);
          block.input = call.args;
          return call;
        });
        if (reason === "tool_use" ? !calls.length : !["end_turn", "stop_sequence"].includes(reason) || !!calls.length) return truncated();
        for (const call of calls) yield { type: "call", call };
        yield { type: "end", reason: calls.length ? "tools" : "stop", native: states.map(({ block }) => block) };
        return;
      }
    }
    return truncated();
  } };
}
