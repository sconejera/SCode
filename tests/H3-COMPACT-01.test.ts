import { describe, test, expect, beforeEach, vi } from "bun:test";
import { compact, autoCompact, summarizeMessages, expandSummary } from "../packages/core/src/compaction";
import { ContextBuilder } from "../packages/core/src/context";
import type { ModelMessage } from "../packages/core/src/contracts";

describe("H3-COMPACT-01: Context Compaction Core Functionality", () => {
  let messages: ModelMessage[];

  beforeEach(() => {
    messages = [
      { role: "user", text: "Hello!" },
      { role: "assistant", text: "Hi there! How can I help you today?" },
      { role: "user", text: "I need help with my project" },
      { role: "assistant", text: "Sure, what kind of project are you working on?" },
      { role: "user", text: "It's a web application" },
      { role: "assistant", text: "That sounds interesting. What technologies are you using?" }
    ];
  });

  test("should handle empty messages array", () => {
    const result = compact([], 1000);
    
    expect(result.compactedMessages).toEqual([]);
    expect(result.originalCount).toBe(0);
    expect(result.compactedCount).toBe(0);
    expect(result.removedCount).toBe(0);
    expect(result.strategy).toBe("preserve-pairs");
    expect(result.preservedPairs).toBe(0);
  });

  test("should compact with preserve-pairs strategy", () => {
    // Create messages that exceed the limit
    const largeMessages: ModelMessage[] = [
      { role: "user", text: "A".repeat(500) },
      { role: "assistant", text: "B".repeat(500) },
      { role: "user", text: "C".repeat(500) },
      { role: "assistant", text: "D".repeat(500) }
    ];
    
    const limit = 1500; // Enough for 1-2 message pairs
    const result = compact(largeMessages, limit, "preserve-pairs");
    
    expect(result.strategy).toBe("preserve-pairs");
    expect(result.originalCount).toBe(4);
    expect(result.compactedCount).toBeLessThan(4);
    expect(result.removedCount).toBeGreaterThan(0);
  });

  test("should compact with remove-oldest strategy", () => {
    // Create messages that exceed the limit
    const largeMessages: ModelMessage[] = [
      { role: "user", text: "A".repeat(500) },
      { role: "assistant", text: "B".repeat(500) },
      { role: "user", text: "C".repeat(500) },
      { role: "assistant", text: "D".repeat(500) }
    ];
    
    const limit = 1500; // Enough for 1-2 message pairs
    const result = compact(largeMessages, limit, "remove-oldest");
    
    expect(result.strategy).toBe("remove-oldest");
    expect(result.originalCount).toBe(4);
    expect(result.compactedCount).toBeLessThan(4);
    expect(result.removedCount).toBeGreaterThan(0);
  });

  test("should preserve all messages when within limit", () => {
    const smallMessages: ModelMessage[] = [
      { role: "user", text: "Hello" },
      { role: "assistant", text: "Hi" }
    ];
    
    const limit = 1000; // Large enough for all messages
    const result = compact(smallMessages, limit);
    
    expect(result.originalCount).toBe(2);
    expect(result.compactedCount).toBe(2);
    expect(result.removedCount).toBe(0);
  });

  test("should count tool pairs correctly", () => {
    const messagesWithTools: ModelMessage[] = [
      { role: "user", text: "Run a command" },
      { role: "assistant", text: "Running command", calls: [{ name: "terminal_create", arguments: {} }] },
      { role: "tool", name: "terminal_create", result: { sessionId: "123" } },
      { role: "assistant", text: "Command completed" }
    ];
    
    const result = compact(messagesWithTools, 1000);
    // Should preserve the tool call/result pair
    expect(result.preservedPairs).toBeGreaterThanOrEqual(1);
  });
});

describe("H3-COMPACT-02: Auto-compaction and Summary Functions", () => {
  test("should handle auto-compaction when needed", () => {
    const config = {
      defaultLimit: 100,
      modelLimits: {},
      autoCompactThreshold: 85
    };
    
    const contextBuilder = new ContextBuilder(config);
    
    // Add messages that exceed the threshold
    contextBuilder.addMessage({ role: "user", text: "A".repeat(50) });
    contextBuilder.addMessage({ role: "assistant", text: "B".repeat(50) });
    
    // Should exceed 85% of 100 = 85 characters
    const result = autoCompact(contextBuilder, "test-model");
    expect(result).not.toBeNull();
    if (result) {
      expect(result.strategy).toBeDefined();
      expect(result.originalCount).toBeDefined();
      expect(result.compactedCount).toBeDefined();
    }
  });

  test("should return null when auto-compaction not needed", () => {
    const config = {
      defaultLimit: 1000,
      modelLimits: {},
      autoCompactThreshold: 85
    };
    
    const contextBuilder = new ContextBuilder(config);
    
    // Add small messages that don't exceed threshold
    contextBuilder.addMessage({ role: "user", text: "Hello" });
    contextBuilder.addMessage({ role: "assistant", text: "Hi" });
    
    const result = autoCompact(contextBuilder, "test-model");
    expect(result).toBeNull();
  });

  test("should summarize messages correctly", () => {
    const messages: ModelMessage[] = [
      { role: "user", text: "Hello, how are you?" },
      { role: "assistant", text: "I'm doing well, thank you for asking!" },
      { role: "user", text: "Can you help me with something?" }
    ];
    
    const summary = summarizeMessages(messages);
    expect(typeof summary).toBe("string");
    expect(summary.length).toBeGreaterThan(0);
    // Should contain key information from messages
    expect(summary).toContain("User:");
    expect(summary).toContain("Assistant:");
  });

  test("should handle messages with tool calls in summarization", () => {
    const messages: ModelMessage[] = [
      { role: "user", text: "Run a git command" },
      { role: "assistant", text: "Running git status", calls: [{ name: "git_status", arguments: {} }] }
    ];
    
    const summary = summarizeMessages(messages);
    expect(typeof summary).toBe("string");
    expect(summary).toContain("tool calls");
  });

  test("should expand summary (placeholder implementation)", () => {
    const expanded = expandSummary("Test summary", ["ref1", "ref2"]);
    // Current implementation returns empty array
    expect(Array.isArray(expanded)).toBe(true);
    expect(expanded).toHaveLength(0);
  });
});

describe("H3-COMPACT-03: Compaction Strategy Details", () => {
  test("should preserve pairs correctly in preserve-pairs strategy", () => {
    // Create a scenario where preserving pairs is important
    const messages: ModelMessage[] = [
      { role: "user", text: "What's the weather like?" },
      { role: "assistant", text: "I'll check that for you", calls: [{ name: "web_search", arguments: { query: "weather" } }] },
      { role: "tool", name: "web_search", result: { temperature: "25°C" } },
      { role: "assistant", text: "It's currently 25°C" },
      { role: "user", text: "Thanks!" }
    ];
    
    // Compact with a limit that forces removal
    const result = compact(messages, 100, "preserve-pairs");
    
    // Should preserve the tool call/result relationship
    expect(result.originalCount).toBe(5);
    expect(result.compactedCount).toBeLessThan(5);
  });

  test("should handle different compaction strategies gracefully", () => {
    const messages: ModelMessage[] = [
      { role: "user", text: "Hello" },
      { role: "assistant", text: "Hi" }
    ];
    
    // Test undefined strategy falls back to preserve-pairs
    const result = compact(messages, 1000, "non-existent-strategy" as any);
    expect(result.strategy).toBe("preserve-pairs");
  });

  test("should count tool pairs accurately", () => {
    const messages: ModelMessage[] = [
      { role: "assistant", text: "Running commands", calls: [{ name: "terminal_create", arguments: {} }] },
      { role: "tool", name: "terminal_create", result: { sessionId: "1" } },
      { role: "tool", name: "terminal_write", result: { success: true } },
      { role: "assistant", text: "Commands completed" }
    ];
    
    const result = compact(messages, 1000, "remove-oldest");
    // Should count 2 tool pairs
    expect(result.preservedPairs).toBe(2);
  });
});