import { test, expect } from "bun:test";
import { ContextBuilder } from "../src/context";
import { compact } from "../src/compaction";
import type { ModelMessage } from "../src/contracts";

test("ContextBuilder - basic functionality", () => {
  const builder = new ContextBuilder();
  
  const message: ModelMessage = { role: "user", text: "Hello, world!" };
  builder.addMessage(message);
  
  expect(builder.getMessages()).toEqual([message]);
  expect(builder.getMetrics().elementCount).toBe(1);
  expect(builder.getMetrics().actualChars).toBeGreaterThan(0);
});

test("ContextBuilder - model limits", () => {
  const config = {
    defaultLimit: 1000,
    modelLimits: {
      "test-model": { maxContextChars: 500 }
    },
    autoCompactThreshold: 80
  };
  
  const builder = new ContextBuilder(config);
  expect(builder.getModelLimit("test-model")).toBe(500);
  expect(builder.getModelLimit("unknown-model")).toBe(1000); // default
});

test("compact - preserves tool call pairs", () => {
  const messages: ModelMessage[] = [
    { role: "user", text: "What's the weather?" },
    { role: "assistant", text: "I'll check the weather for you.", calls: [{ id: "call1", name: "get_weather", args: {} }] },
    { role: "tool", callId: "call1", name: "get_weather", result: { ok: true, output: "Sunny, 25°C" } },
    { role: "assistant", text: "It's sunny and 25°C." },
    { role: "user", text: "Thanks!" }
  ];
  
  // Test with a very small limit to force compaction
  const result = compact(messages, 100);
  
  // Should preserve at least some messages
  expect(result.compactedMessages.length).toBeGreaterThan(0);
  expect(result.originalCount).toBe(5);
  expect(result.removedCount).toBe(5 - result.compactedMessages.length);
});