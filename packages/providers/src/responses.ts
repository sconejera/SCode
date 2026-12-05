import type { JsonObject, ModelAdapter, ModelMessage } from "../../core/src/contracts.ts";
import { checkedAttachment, dataUrl, functions, images, resultText, userAttachments } from "./compatible.ts";
import { ProviderError, record, type ProviderProfile } from "./profile.ts";
import { frames, items, object, send, toolCall, truncated, usage } from "./wire.ts";

function responseInput(messages: readonly ModelMessage[]): JsonObject[] {
  const input: JsonObject[] = [];
  for (const message of messages) {
    if (message.role === "tool") {
      input.push({ type: "function_call_output", call_id: message.callId, output: resultText(message) });
    } else if (message.role === "assistant") {
      if (Array.isArray(message.native)) {
        input.push(...message.native.map((item) => object(item, "salida previa de Responses")));
        continue;
      }
      if (message.text) input.push({ role: "assistant", content: message.text });
      for (const call of message.calls ?? []) {
        input.push({ type: "function_call", call_id: call.id, name: call.name, arguments: JSON.stringify(call.args) });
      }
    } else {
      const attachments = userAttachments(message);
      if (!attachments.length) input.push({ role: message.role, content: message.text });
      else input.push({ role: "user", content: [
        { type: "input_text", text: message.text },
        ...attachments.map((value): JsonObject => {
          const attachment = checkedAttachment(value, [...images, "application/pdf"]);
          return attachment.mimeType === "application/pdf"
            ? { type: "input_file", filename: attachment.name ?? "document.pdf", file_data: dataUrl(attachment) }
            : { type: "input_image", image_url: dataUrl(attachment), detail: "auto" };
        }),
      ] });
    }
  }
  return input;
}

export function responsesAdapter(profile: ProviderProfile, secret: string | undefined): ModelAdapter {
  return { async *stream(messages, tools, signal) {
    const response = await send(profile, secret, "responses", signal, {
      model: profile.model, stream: true, store: false, include: ["reasoning.encrypted_content"],
      max_output_tokens: profile.maxOutputTokens, input: responseInput(messages),
      ...(tools.length ? { tools: functions(tools).map((fn) => ({ type: "function", strict: false, ...fn })) } : {}),
    });
    for await (const frame of frames(response, "sse")) {
      if (frame === "done") return truncated();
      if (frame.type === "response.output_text.delta" && typeof frame.delta === "string") {
        yield { type: "text", text: frame.delta };
      } else if (["error", "response.failed"].includes(String(frame.type))) {
        throw new ProviderError("Responses interrumpió la generación.", "remote");
      } else if (frame.type === "response.completed" || frame.type === "response.incomplete") {
        const completed = object(frame.response, "respuesta final");
        const metrics = record(completed.usage);
        const measured = usage(metrics?.input_tokens, metrics?.output_tokens);
        if (measured) yield measured;
        if (frame.type === "response.incomplete") {
          yield { type: "end", reason: "limit" };
          return;
        }
        const native = items(completed.output).map((entry) => object(entry, "elemento de salida"));
        const calls = native.filter((entry) => entry.type === "function_call").map((entry) => {
          if (entry.status !== undefined && entry.status !== "completed") return truncated();
          return toolCall(entry.call_id, entry.name, entry.arguments);
        });
        for (const call of calls) yield { type: "call", call };
        yield { type: "end", reason: calls.length ? "tools" : "stop", native };
        return;
      }
    }
    return truncated();
  } };
}
