import { describe, test, expect, beforeEach } from "bun:test";
import { ContextBuilder } from "../packages/core/src/context";
import type { ModelMessage } from "../packages/core/src/contracts";

describe("H3-CONTEXT-01: Context Builder Core Functionality", () => {
  let contextBuilder: ContextBuilder;

  beforeEach(() => {
    contextBuilder = new ContextBuilder();
  });

  test("should initialize with default configuration", () => {
    expect(contextBuilder).toBeInstanceOf(ContextBuilder);
    
    const config = contextBuilder.getConfig();
    expect(config.defaultLimit).toBe(112000);
    expect(config.autoCompactThreshold).toBe(85);
    expect(config.modelLimits).toEqual({});
  });

  test("should initialize with custom configuration", () => {
    const customConfig = {
      defaultLimit: 50000,
      modelLimits: {
        "test-model": { maxContextChars: 30000 }
      },
      autoCompactThreshold: 90
    };
    
    const customContextBuilder = new ContextBuilder(customConfig);
    const config = customContextBuilder.getConfig();
    
    expect(config.defaultLimit).toBe(50000);
    expect(config.autoCompactThreshold).toBe(90);
    expect(config.modelLimits["test-model"]).toEqual({ maxContextChars: 30000 });
  });

  test("should add a single message", () => {
    const message: ModelMessage = {
      role: "user",
      text: "Hello, world!"
    };
    
    contextBuilder.addMessage(message);
    
    const messages = contextBuilder.getMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toEqual(message);
  });

  test("should add multiple messages", () => {
    const messages: ModelMessage[] = [
      { role: "user", text: "Hello!" },
      { role: "assistant", text: "Hi there!" },
      { role: "user", text: "How are you?" }
    ];
    
    contextBuilder.addMessages(messages);
    
    const retrievedMessages = contextBuilder.getMessages();
    expect(retrievedMessages).toHaveLength(3);
    expect(retrievedMessages).toEqual(messages);
  });

  test("should calculate context size correctly", () => {
    const message: ModelMessage = {
      role: "user",
      text: "Hello, world!"
    };
    
    contextBuilder.addMessage(message);
    
    const size = contextBuilder.calculateSize();
    // Should be the JSON stringified length of the message
    const expectedSize = JSON.stringify(message).length;
    expect(size).toBe(expectedSize);
  });

  test("should get model-specific limit", () => {
    const config = {
      defaultLimit: 50000,
      modelLimits: {
        "small-model": { maxContextChars: 30000 },
        "large-model": { maxContextChars: 100000 }
      },
      autoCompactThreshold: 85
    };
    
    const customContextBuilder = new ContextBuilder(config);
    
    expect(customContextBuilder.getModelLimit("small-model")).toBe(30000);
    expect(customContextBuilder.getModelLimit("large-model")).toBe(100000);
    expect(customContextBuilder.getModelLimit("unknown-model")).toBe(50000); // default
  });

  test("should check if context exceeds limit", () => {
    const config = {
      defaultLimit: 100,
      modelLimits: {},
      autoCompactThreshold: 85
    };
    
    const smallContextBuilder = new ContextBuilder(config);
    
    // Add a small message
    smallContextBuilder.addMessage({ role: "user", text: "Hi" });
    expect(smallContextBuilder.exceedsLimit("test-model")).toBe(false);
    
    // Add a large message to exceed threshold
    smallContextBuilder.addMessage({ role: "user", text: "A".repeat(100) });
    // Should exceed 85% of 100 = 85 characters
    expect(smallContextBuilder.exceedsLimit("test-model")).toBe(true);
  });

  test("should preserve history", () => {
    const messages: ModelMessage[] = [
      { role: "user", text: "Hello!" },
      { role: "assistant", text: "Hi there!" }
    ];
    
    contextBuilder.addMessages(messages);
    
    const preserved = contextBuilder.preserveHistory();
    expect(preserved).toHaveLength(2);
    expect(preserved).toEqual(messages);
    
    // Modifying the returned array shouldn't affect internal state
    preserved.push({ role: "user", text: "New message" });
    
    const originalMessages = contextBuilder.getMessages();
    expect(originalMessages).toHaveLength(2);
  });

  test("should get current metrics", () => {
    const initialMetrics = contextBuilder.getMetrics();
    expect(initialMetrics.actualChars).toBe(0);
    expect(initialMetrics.elementCount).toBe(0);
    
    contextBuilder.addMessage({ role: "user", text: "Hello!" });
    
    const updatedMetrics = contextBuilder.getMetrics();
    expect(updatedMetrics.actualChars).toBeGreaterThan(0);
    expect(updatedMetrics.elementCount).toBe(1);
  });

  test("should reset context builder", () => {
    contextBuilder.addMessage({ role: "user", text: "Hello!" });
    contextBuilder.addMessage({ role: "assistant", text: "Hi!" });
    
    expect(contextBuilder.getMessages()).toHaveLength(2);
    expect(contextBuilder.getMetrics().elementCount).toBe(2);
    
    contextBuilder.reset();
    
    expect(contextBuilder.getMessages()).toHaveLength(0);
    expect(contextBuilder.getMetrics().actualChars).toBe(0);
    expect(contextBuilder.getMetrics().elementCount).toBe(0);
  });
});

describe("H3-CONTEXT-02: Context Builder Summary Management", () => {
  let contextBuilder: ContextBuilder;

  beforeEach(() => {
    contextBuilder = new ContextBuilder();
  });

  test("should create and retrieve summaries", () => {
    const summary = contextBuilder.createSummary(
      "test-summary", 
      "This is a test summary", 
      ["ref1", "ref2"]
    );
    
    expect(summary.version).toBe(1);
    expect(summary.summary).toBe("This is a test summary");
    expect(summary.references).toEqual(["ref1", "ref2"]);
    expect(typeof summary.timestamp).toBe("string");
    
    const retrieved = contextBuilder.getSummary("test-summary");
    expect(retrieved).toEqual(summary);
  });

  test("should increment version when recreating summary with same ID", () => {
    contextBuilder.createSummary("test-summary", "First version", []);
    const secondVersion = contextBuilder.createSummary("test-summary", "Second version", []);
    
    expect(secondVersion.version).toBe(2);
    
    const retrieved = contextBuilder.getSummary("test-summary");
    expect(retrieved?.version).toBe(2);
    expect(retrieved?.summary).toBe("Second version");
  });

  test("should get all summaries", () => {
    contextBuilder.createSummary("summary-1", "First summary", ["ref1"]);
    contextBuilder.createSummary("summary-2", "Second summary", ["ref2"]);
    
    const allSummaries = contextBuilder.getAllSummaries();
    expect(allSummaries.size).toBe(2);
    expect(allSummaries.has("summary-1")).toBe(true);
    expect(allSummaries.has("summary-2")).toBe(true);
  });

  test("should return undefined for non-existent summary", () => {
    const summary = contextBuilder.getSummary("non-existent");
    expect(summary).toBeUndefined();
  });
});