import { expect, test } from "bun:test";
import type { ModelDelta, ModelMessage, ToolSpec } from "../packages/core/src/contracts";
import { createAdapter, evidence, hasCapability, listModels, probeTools, routeModel, validateProfile, type Protocol } from "../packages/providers/src/index";

const tools: ToolSpec[] = [{ name: "read_count", description: "Reads a fixture count.", schema: { type: "object" } }];
const user: ModelMessage = { role: "user", text: "Use read_count." };

function stream(mode: "sse" | "ndjson", ...events: unknown[]): Response {
  const text = mode === "sse"
    ? events.map((event) => `data: ${event === "[DONE]" ? event : JSON.stringify(event)}\r\n\r\n`).join("")
    : events.map((event) => JSON.stringify(event)).join("\n");
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset === bytes.length) controller.close();
      else {
        const next = bytes.subarray(offset, offset + 11);
        controller.enqueue(next);
        offset += next.length;
      }
    },
  });
  return new Response(body, { headers: { "content-type": mode === "sse" ? "text/event-stream" : "application/x-ndjson" } });
}

async function collect(events: AsyncIterable<ModelDelta>): Promise<ModelDelta[]> {
  const deltas: ModelDelta[] = [];
  for await (const event of events) deltas.push(event);
  return deltas;
}

function fixture(protocol: Protocol, fetch: (request: Request) => Response | Promise<Response>) {
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch });
  const profile = validateProfile({ id: protocol, protocol, endpoint: server.url.href, model: "fixture-model", maxOutputTokens: 128 });
  return { server, profile, adapter: createAdapter(profile), signal: new AbortController().signal };
}

function chat(delta: object, finish_reason: string | null = null) {
  return { choices: [{ index: 0, delta, finish_reason }] };
}

test("RC-01: chat accumulates fragmented tool arguments and correlates results", async () => {
  let calls = 0;
  const { server, adapter, signal } = fixture("openai-chat", async (request) => {
    expect(new URL(request.url).pathname).toBe("/chat/completions");
    const body = await request.json() as { messages: object[] };
    if (calls++ > 0) {
      expect(body.messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "call_123", content: "7" });
      return stream("sse", chat({ content: "Result: 7" }, "stop"), "[DONE]");
    }
    return stream("sse", chat({ content: "Contaré. " }),
      chat({ tool_calls: [{ index: 0, id: "call_123", function: { name: "read_count", arguments: '{"n' } }] }),
      chat({ tool_calls: [{ index: 0, function: { arguments: '":1}' } }] }), chat({}, "tool_calls"), "[DONE]");
  });
  try {
    const first = await collect(adapter.stream([user], tools, signal));
    const call = first.find((event) => event.type === "call")?.call;
    expect(call).toEqual({ id: "call_123", name: "read_count", args: { n: 1 } });
    expect(first.at(-1)).toEqual({ type: "end", reason: "tools" });
    if (!call) throw new Error("Expected a tool call");
    const second = await collect(adapter.stream([user, { role: "assistant", text: "Contaré. ", calls: [call] },
      { role: "tool", callId: call.id, name: call.name, result: { ok: true, output: 7 } }], tools, signal));
    expect(second.at(-1)).toEqual({ type: "end", reason: "stop" });
  } finally { await server.stop(true); }
});

test("RC-02: Responses never emits a structured call before completed", async () => {
  const { server, adapter, signal } = fixture("openai-responses", () => stream("sse",
    { type: "response.function_call_arguments.done", item_id: "fc_1", arguments: "{}" },
    { type: "response.output_item.done", item: { type: "function_call", call_id: "call_1", name: "read_count", arguments: "{}" } }));
  try {
    const emitted: ModelDelta[] = [];
    const consume = async () => { for await (const event of adapter.stream([user], tools, signal)) emitted.push(event); };
    await expect(consume()).rejects.toThrow("sin confirmación final");
    expect(emitted.some(({ type }) => type === "call")).toBeFalse();
  } finally { await server.stop(true); }
});

test("A-04: tool probing returns the structured result before recording evidence", async () => {
  let calls = 0;
  const { server, adapter, signal } = fixture("ollama", async (request) => {
    expect(new URL(request.url).pathname).toBe("/api/chat");
    const body = await request.json() as { messages: { role: string; tool_name?: string; content: string }[] };
    if (calls++ === 0) return stream("ndjson", { message: { tool_calls: [{ function: { name: "scode_probe", arguments: {} } }] }, done: false },
      { done: true, done_reason: "stop" });
    const last = body.messages.at(-1);
    expect(last).toMatchObject({ role: "tool", tool_name: "scode_probe" });
    const nonce = JSON.parse(last!.content).output;
    return stream("ndjson", { message: { content: nonce }, done: false }, { done: true, done_reason: "stop" });
  });
  try {
    const first = await collect(adapter.stream([user], [{ name: "scode_probe", description: "Returns a randomly generated test value.", schema: {}}], signal));
    const call = first.find((event) => event.type === "call")?.call;
    if (!call) throw new Error("Expected a tool call");
    const second = await collect(adapter.stream([user, { role: "assistant", text: "", calls: [call] },
      { role: "tool", callId: call.id, name: call.name, result: { ok: true, output: "fixture-nonce" } }], [], signal));
    expect(second.at(-1)).toEqual({ type: "end", reason: "stop" });
    expect(calls).toBe(2);
  } finally { await server.stop(true); }
});

test("RC-09: a permission failure blocks probing without claiming tool absence", async () => {
  const { server, profile, signal } = fixture("nvidia-nim", () => new Response("", { status: 403 }));
  try {
    expect((await probeTools(profile, undefined, signal)).status).toBe("blocked");
    await expect(listModels(profile, undefined, signal)).rejects.toMatchObject({ kind: "access", status: 403 });
  } finally { await server.stop(true); }
});

test("A-04: an unauthorized or changed profile is never substituted for an explicit selection", () => {
  const profile = validateProfile({ id: "one", protocol: "ollama", endpoint: "http://127.0.0.1:11434", model: "original", maxOutputTokens: 32 });
  profile.capabilities = { tools: evidence(profile, "observed", "fixture") };
  expect(hasCapability(profile, "tools")).toBeTrue();
  expect(hasCapability({ ...profile, model: "other" }, "tools")).toBeFalse();
  expect(() => routeModel([profile], { allowedIds: [], capabilities: ["tools"] })).toThrow("autorizado");
  expect(() => routeModel([profile], { allowedIds: [profile.id], preferred: "missing", capabilities: ["tools"] })).toThrow("compatible");
});

test("Gemini preserves the signed model part and the source function ID", async () => {
  let calls = 0;
  const toolPart = { thoughtSignature: "opaque-fixture", functionCall: { id: "gemini-call", name: "read_count", args: {} } };
  const { server, adapter, signal } = fixture("gemini", async (request) => {
    const body = await request.json() as { contents: { role: string; parts: object[] }[] };
    if (calls++ > 0) {
      expect(body.contents).toContainEqual({ role: "model", parts: [toolPart] });
      expect(body.contents.at(-1)).toEqual({ role: "user", parts: [{ functionResponse: { id: "gemini-call", name: "read_count", response: { ok: true, output: 7 } } }] });
      return stream("sse", { candidates: [{ content: { parts: [{ text: "7" }] }, finishReason: "STOP" }] });
    }
    return stream("sse", { candidates: [{ content: { parts: [toolPart] }, finishReason: "STOP" }] });
  });
  try {
    const first = await collect(adapter.stream([user], tools, signal));
    const call = first.find((event) => event.type === "call")?.call;
    const end = first.find((event) => event.type === "end");
    if (!call || !end) throw new Error("Expected Gemini tool result request");
    expect((await collect(adapter.stream([user, { role: "assistant", text: "", calls: [call], native: end.native },
      { role: "tool", callId: call.id, name: call.name, result: { ok: true, output: 7 } }], tools, signal))).at(-1)?.type).toBe("end");
  } finally { await server.stop(true); }
});

test("Anthropic accumulates tool input deltas and replays failed results with the source ID", async () => {
  let calls = 0;
  const { server, adapter, signal } = fixture("anthropic", async (request) => {
    const body = await request.json() as { messages: { role: string; content: object[] }[] };
    if (calls++ > 0) {
      expect(body.messages.at(-2)).toEqual({ role: "assistant", content: [{ type: "tool_use", id: "toolu_fixture", name: "read_count", input: { n: 1 } }] });
      expect(body.messages.at(-1)).toMatchObject({ role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_fixture", is_error: true }] });
      return stream("sse", { type: "message_delta", delta: { stop_reason: "end_turn" } }, { type: "message_stop" });
    }
    return stream("sse", { type: "message_start", message: { usage: { input_tokens: 12 } } },
      { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "toolu_fixture", name: "read_count", input: {} } },
      { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"n"' } },
      { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: ':1}' } },
      { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 3 } },
      { type: "message_stop" });
  });
  try {
    const first = await collect(adapter.stream([user], tools, signal));
    expect(first[0]).toEqual({ type: "usage", input: 12, output: 3 });
    const call = first.find((event) => event.type === "call")?.call;
    const end = first.find((event) => event.type === "end");
    if (!call || !end) throw new Error("Expected Anthropic tool result request");
    const second = await collect(adapter.stream([user, { role: "assistant", text: "", calls: [call], native: end.native },
      { role: "tool", callId: call.id, name: call.name, result: { ok: false, output: "Fixture failure" } }], tools, signal));
    expect(second.at(-1)?.type).toBe("end");
  } finally { await server.stop(true); }
});

test("Los perfiles firmados son optativos, sin proveedor ni credencial API implícitos", () => {
  const base = { id: "custom", protocol: "openai-chat", endpoint: "https://example.com/v1", model: "selected", maxOutputTokens: 64 };
  const auth = { type: "sigv4" as const, profile: "work", region: "us-east-2", service: "bedrock" };
  const signed = validateProfile({ ...base, authentication: auth });
  expect(signed.authentication).toEqual(auth);
  expect(validateProfile(base).authentication).toBeUndefined();
  expect(() => validateProfile({ ...base, authentication: auth, credential: "API_KEY" })).toThrow();
  expect(() => validateProfile({ ...base, endpoint: "http://127.0.0.1:9999", authentication: auth })).toThrow();
  signed.capabilities = { tools: evidence(signed, "declared", "fixture") };
  expect(hasCapability({ ...signed, authentication: { ...signed.authentication!, profile: "other" } }, "tools")).toBeFalse();
});

test("Una clave API explícita se transmite al endpoint compatible elegido", async () => {
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
    expect(request.headers.get("authorization")).toBe("Bearer fixture-key");
    expect(new URL(request.url).pathname).toBe("/v1/chat/completions");
    return stream("sse", chat({ content: "ok" }, "stop"), "[DONE]");
  } });
  try {
    const profile = validateProfile({ id: "custom", protocol: "openai-chat", endpoint: server.url.href + "v1", model: "fixture", credential: "FIXTURE_API_KEY", maxOutputTokens: 64 });
    expect((await collect(createAdapter(profile, "fixture-key").stream([user], [], new AbortController().signal))).at(-1)).toEqual({ type: "end", reason: "stop" });
  } finally { await server.stop(true); }
});
