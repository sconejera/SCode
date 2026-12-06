# Context and Compaction System

The context and compaction system in SCode manages conversation history and ensures efficient use of model context windows while preserving important information.

## Components

### ContextBuilder

The `ContextBuilder` class is responsible for:
- Building and maintaining conversation context
- Tracking context size and metrics
- Managing model-specific limits
- Creating and storing versioned summaries

```typescript
import { ContextBuilder } from "./context";

const builder = new ContextBuilder({
  defaultLimit: 112000,
  modelLimits: {
    "gpt-4": { maxContextChars: 112000 },
    "claude-3": { maxContextChars: 180000 }
  },
  autoCompactThreshold: 85
});

builder.addMessage({ role: "user", text: "Hello!" });
```

### Compaction

The compaction system provides several strategies for reducing context size:
- `preserve-pairs`: Maintains tool call/response pairs together
- `summarize-groups`: Summarizes groups of messages (placeholder implementation)
- `remove-oldest`: Removes oldest messages first

```typescript
import { compact } from "./compaction";

const result = compact(messages, 112000, "preserve-pairs");
console.log(`Removed ${result.removedCount} messages, preserved ${result.preservedPairs} pairs`);
```

## Features

1. **Model-specific limits**: Different models have different context window sizes
2. **Auto-compaction**: Automatically compacts context when it exceeds threshold
3. **Pair preservation**: Ensures tool call/result pairs are kept together
4. **Metrics tracking**: Monitors actual vs estimated context sizes
5. **Versioned summaries**: Creates referenceable summaries for selective expansion
6. **History preservation**: Maintains original context for resumption

## Integration

The context system is integrated into the engine's `runTurn` function, where it:
1. Builds context from journal messages
2. Checks if auto-compaction is needed
3. Applies appropriate compaction strategy
4. Reports compaction events to the journal