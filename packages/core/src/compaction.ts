import { type ModelMessage, type ToolCall, type ToolResult } from "./contracts.ts";
import { ContextBuilder } from "./context.ts";

/**
 * Compaction strategy options
 */
export type CompactionStrategy = "preserve-pairs" | "summarize-groups" | "remove-oldest";

/**
 * Compaction result with metadata
 */
export interface CompactionResult {
  compactedMessages: ModelMessage[];
  originalCount: number;
  compactedCount: number;
  removedCount: number;
  strategy: CompactionStrategy;
  preservedPairs: number;
}

/**
 * Advanced context compaction that preserves tool call/result pairs
 * and maintains effective instructions
 */
export function compact(
  messages: readonly ModelMessage[], 
  limit: number,
  strategy: CompactionStrategy = "preserve-pairs"
): CompactionResult {
  if (messages.length === 0) {
    return {
      compactedMessages: [],
      originalCount: 0,
      compactedCount: 0,
      removedCount: 0,
      strategy,
      preservedPairs: 0
    };
  }

  switch (strategy) {
    case "preserve-pairs":
      return compactPreservePairs(messages, limit);
    case "summarize-groups":
      return compactSummarizeGroups(messages, limit);
    case "remove-oldest":
      return compactRemoveOldest(messages, limit);
    default:
      return compactPreservePairs(messages, limit);
  }
}

/**
 * Compact context while preserving tool call/result pairs
 */
function compactPreservePairs(
  messages: readonly ModelMessage[], 
  limit: number
): CompactionResult {
  // Group messages into logical units (assistant message + associated tool responses)
  const groups: ModelMessage[][] = [];
  
  for (const message of messages) {
    // Tool responses are grouped with their preceding assistant message
    if (message.role === "tool" && groups.length > 0) {
      groups[groups.length - 1].push(message);
    } else {
      // New group for assistant, user, or system messages
      groups.push([message]);
    }
  }

  // Reverse groups to start from the most recent
  const reversedGroups = [...groups].reverse();
  
  // Select groups while staying within limit
  const selectedGroups: ModelMessage[][] = [];
  let totalSize = 0;
  let preservedPairs = 0;
  
  for (const group of reversedGroups) {
    const groupSize = group.reduce((sum, msg) => sum + JSON.stringify(msg).length, 0);
    
    // Always include the most recent group, then check if we can fit more
    if (selectedGroups.length === 0 || (totalSize + groupSize <= limit)) {
      selectedGroups.push(group);
      totalSize += groupSize;
      
      // Count preserved tool call/result pairs
      const toolResponses = group.filter(msg => msg.role === "tool").length;
      if (toolResponses > 0) {
        preservedPairs += toolResponses;
      }
    } else {
      // Stop when adding another group would exceed the limit
      break;
    }
  }
  
  // Reverse back to chronological order
  const compactedMessages = selectedGroups.reverse().flat();
  
  return {
    compactedMessages,
    originalCount: messages.length,
    compactedCount: compactedMessages.length,
    removedCount: messages.length - compactedMessages.length,
    strategy: "preserve-pairs",
    preservedPairs
  };
}

/**
 * Compact by summarizing message groups
 */
function compactSummarizeGroups(
  messages: readonly ModelMessage[],
  limit: number
): CompactionResult {
  if (messages.length === 0) {
    return {
      compactedMessages: [],
      originalCount: 0,
      compactedCount: 0,
      removedCount: 0,
      strategy: "summarize-groups",
      preservedPairs: 0
    };
  }

  // Group messages into logical conversation units
  const groups: ModelMessage[][] = [];
  
  for (const message of messages) {
    // Tool responses are grouped with their preceding assistant message
    if (message.role === "tool" && groups.length > 0) {
      groups[groups.length - 1].push(message);
    } else {
      // New group for assistant, user, or system messages
      groups.push([message]);
    }
  }

  // Determine which groups to summarize vs preserve
  // We'll preserve the most recent group fully, and summarize older ones
  if (groups.length <= 1) {
    // If we have 0 or 1 groups, just return as-is
    return {
      compactedMessages: [...messages],
      originalCount: messages.length,
      compactedCount: messages.length,
      removedCount: 0,
      strategy: "summarize-groups",
      preservedPairs: countToolPairs(messages)
    };
  }

  // Reverse groups to process from most recent to oldest
  const reversedGroups = [...groups].reverse();
  
  // Calculate sizes and determine what to preserve vs summarize
  const groupSizes: number[] = reversedGroups.map(group => 
    group.reduce((sum, msg) => sum + JSON.stringify(msg).length, 0)
  );

  // Always preserve the most recent group fully
  const compactedGroups: ModelMessage[][] = [reversedGroups[0]];
  let totalSize = groupSizes[0];
  let preservedPairs = 0;
  
  // Count preserved pairs from the first group
  const firstGroupToolResponses = reversedGroups[0].filter(msg => msg.role === "tool").length;
  preservedPairs += firstGroupToolResponses;

  // Process remaining groups from newest to oldest
  for (let i = 1; i < reversedGroups.length; i++) {
    const group = reversedGroups[i];
    const groupSize = groupSizes[i];
    
    // Create a summary message for this group
    const summaryText = summarizeMessages(group);
    const summaryMessage: ModelMessage = {
      role: "assistant",
      text: `[Summary] ${summaryText}`
    };
    
    const summarySize = JSON.stringify(summaryMessage).length;
    
    // Check if we can add this summary without exceeding limit
    if (totalSize + summarySize <= limit) {
      compactedGroups.push([summaryMessage]);
      totalSize += summarySize;
    } else {
      // If adding this summary would exceed limit, stop here
      break;
    }
  }
  
  // Convert back to chronological order
  const compactedMessages = compactedGroups.reverse().flat();
  
  return {
    compactedMessages,
    originalCount: messages.length,
    compactedCount: compactedMessages.length,
    removedCount: messages.length - compactedMessages.length,
    strategy: "summarize-groups",
    preservedPairs
  };
}

/**
 * Compact by removing oldest messages
 */
function compactRemoveOldest(
  messages: readonly ModelMessage[],
  limit: number
): CompactionResult {
  let totalSize = messages.reduce((sum, msg) => sum + JSON.stringify(msg).length, 0);
  
  if (totalSize <= limit) {
    return {
      compactedMessages: [...messages],
      originalCount: messages.length,
      compactedCount: messages.length,
      removedCount: 0,
      strategy: "remove-oldest",
      preservedPairs: countToolPairs(messages)
    };
  }
  
  const compactedMessages = [...messages];
  let removedCount = 0;
  let preservedPairs = countToolPairs(messages);
  
  // Remove messages from the beginning until we're within limit
  while (compactedMessages.length > 0 && totalSize > limit) {
    const removed = compactedMessages.shift()!;
    const removedSize = JSON.stringify(removed).length;
    totalSize -= removedSize;
    removedCount++;
    
    // Adjust preserved pairs count if we removed a tool response
    if (removed.role === "tool") {
      preservedPairs = Math.max(0, preservedPairs - 1);
    }
  }
  
  return {
    compactedMessages,
    originalCount: messages.length,
    compactedCount: compactedMessages.length,
    removedCount,
    strategy: "remove-oldest",
    preservedPairs
  };
}

/**
 * Count tool call/result pairs in messages
 */
function countToolPairs(messages: readonly ModelMessage[]): number {
  return messages.filter(msg => msg.role === "tool").length;
}

/**
 * Auto-compaction that respects model limits
 */
export function autoCompact(
  contextBuilder: ContextBuilder,
  modelId: string
): CompactionResult | null {
  if (!contextBuilder.exceedsLimit(modelId)) {
    return null; // No compaction needed
  }
  
  const messages = contextBuilder.getMessages();
  const limit = contextBuilder.getModelLimit(modelId);
  
  return compact(messages, limit);
}

/**
 * Create a summary from messages while preserving essential information
 */
export function summarizeMessages(messages: ModelMessage[]): string {
  // Simple implementation - in a real system, this would use an LLM to create summaries
  const keyPoints: string[] = [];
  
  for (const message of messages) {
    switch (message.role) {
      case "user":
        keyPoints.push(`User: ${message.text.substring(0, 100)}${message.text.length > 100 ? "..." : ""}`);
        break;
      case "assistant":
        if (message.text) {
          keyPoints.push(`Assistant: ${message.text.substring(0, 100)}${message.text.length > 100 ? "..." : ""}`);
        }
        if (message.calls && message.calls.length > 0) {
          keyPoints.push(`Assistant made ${message.calls.length} tool calls`);
        }
        break;
      case "tool":
        keyPoints.push(`Tool ${message.name} responded: ${JSON.stringify(message.result).substring(0, 100)}`);
        break;
      case "system":
        keyPoints.push(`System instruction provided`);
        break;
    }
  }
  
  return keyPoints.join("; ");
}

/**
 * Expand a summarized section back to detailed messages
 * In a real implementation, this would retrieve the original messages
 * from a persistence layer using the summary references.
 */
export function expandSummary(summary: string, references: string[]): ModelMessage[] {
  // Placeholder implementation
  // In a real system, this would fetch original messages using references
  return [];
}