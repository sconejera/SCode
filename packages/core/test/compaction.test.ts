import { test, expect } from "bun:test";
import { compact } from "../src/compaction";
import type { ModelMessage } from "../src/contracts";

test("compact - basic functionality", () => {
  const messages: ModelMessage[] = [
    { role: "user", text: "Hello" },
    { role: "assistant", text: "Hi there!" }
  ];
  
  const result = compact(messages, 1000);
  
  expect(result.compactedMessages).toEqual(messages);
  expect(result.originalCount).toBe(2);
  expect(result.compactedCount).toBe(2);
  expect(result.removedCount).toBe(0);
});

test("compact - removes oldest when over limit", () => {
  const messages: ModelMessage[] = [
    { role: "user", text: "Message 1" },
    { role: "assistant", text: "Response 1" },
    { role: "user", text: "Message 2" },
    { role: "assistant", text: "Response 2" }
  ];
  
  // Very small limit to force removal
  const result = compact(messages, 10, "remove-oldest");
  
  expect(result.compactedMessages.length).toBeLessThan(messages.length);
  expect(result.removedCount).toBeGreaterThan(0);
});

test("compact - preserves pairs strategy", () => {
  const messages: ModelMessage[] = [
    { role: "user", text: "What's the weather?" },
    { role: "assistant", text: "Checking...", calls: [{ id: "1", name: "weather", args: {} }] },
    { role: "tool", callId: "1", name: "weather", result: { ok: true, output: "Sunny" } },
    { role: "assistant", text: "It's sunny!" }
  ];
  
  const result = compact(messages, 1000, "preserve-pairs");
  
  // Should preserve all messages since we're under limit
  expect(result.compactedMessages).toEqual(messages);
  expect(result.preservedPairs).toBe(1); // One tool call/response pair
});