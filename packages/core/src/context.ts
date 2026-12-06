import { type ModelMessage } from "./contracts.ts";

/**
 * Model-specific context limits
 */
export interface ModelLimits {
  maxContextChars: number;
  maxSummaryTokens?: number;  // Optional token limit if supported by model
}

/**
 * Context configuration with model-specific limits
 */
export interface ContextConfig {
  defaultLimit: number;
  modelLimits: Record<string, ModelLimits>;
  autoCompactThreshold: number; // Percentage of limit that triggers auto-compaction
}

/**
 * Versioned summary with references for selective expansion
 */
export interface VersionedSummary {
  version: number;
  timestamp: string;
  summary: string;
  references: string[]; // IDs or hashes that can be expanded
}

/**
 * Metrics for context elements
 */
export interface ContextMetrics {
  actualChars: number;
  estimatedChars?: number;     // For elements that haven't been fully processed yet
  notAvailableChars?: number;  // For elements with unavailable content
  elementCount: number;
}

/**
 * Context builder for constructing and managing conversation context
 */
export class ContextBuilder {
  private messages: ModelMessage[] = [];
  private config: ContextConfig;
  private summaries: Map<string, VersionedSummary> = new Map();
  private metrics: ContextMetrics = {
    actualChars: 0,
    elementCount: 0
  };

  constructor(config: ContextConfig = {
    defaultLimit: 112000,
    modelLimits: {},
    autoCompactThreshold: 85
  }) {
    this.config = config;
  }

  /**
   * Add a message to the context
   */
  addMessage(message: ModelMessage): this {
    this.messages.push(message);
    this.updateMetrics([message]);
    return this;
  }

  /**
   * Add multiple messages to the context
   */
  addMessages(messages: ModelMessage[]): this {
    this.messages.push(...messages);
    this.updateMetrics(messages);
    return this;
  }

  /**
   * Get messages with effective instructions preserved
   */
  getMessages(): ModelMessage[] {
    return [...this.messages];
  }

  /**
   * Get context configuration
   */
  getConfig(): ContextConfig {
    return { ...this.config };
  }

  /**
   * Get current metrics
   */
  getMetrics(): ContextMetrics {
    return { ...this.metrics };
  }

  /**
   * Create a versioned summary with references
   */
  createSummary(id: string, summary: string, references: string[]): VersionedSummary {
    const versionedSummary: VersionedSummary = {
      version: (this.summaries.get(id)?.version || 0) + 1,
      timestamp: new Date().toISOString(),
      summary,
      references
    };
    
    this.summaries.set(id, versionedSummary);
    return versionedSummary;
  }

  /**
   * Get a summary by ID
   */
  getSummary(id: string): VersionedSummary | undefined {
    return this.summaries.get(id);
  }

  /**
   * Get all summaries
   */
  getAllSummaries(): Map<string, VersionedSummary> {
    return new Map(this.summaries);
  }

  /**
   * Calculate total context size
   */
  calculateSize(): number {
    return this.messages.reduce((total, message) => total + JSON.stringify(message).length, 0);
  }

  /**
   * Check if context exceeds model limits
   */
  exceedsLimit(modelId: string): boolean {
    const limit = this.getModelLimit(modelId);
    return this.calculateSize() > limit * (this.config.autoCompactThreshold / 100);
  }

  /**
   * Get model-specific limit
   */
  getModelLimit(modelId: string): number {
    return this.config.modelLimits[modelId]?.maxContextChars || this.config.defaultLimit;
  }

  /**
   * Preserve original history for resumption
   */
  preserveHistory(): ModelMessage[] {
    return [...this.messages];
  }

  /**
   * Update metrics with new messages
   */
  private updateMetrics(messages: ModelMessage[]): void {
    for (const message of messages) {
      const size = JSON.stringify(message).length;
      this.metrics.actualChars += size;
      this.metrics.elementCount++;
    }
  }

  /**
   * Reset the context builder
   */
  reset(): void {
    this.messages = [];
    this.metrics = {
      actualChars: 0,
      elementCount: 0
    };
    this.summaries.clear();
  }
}