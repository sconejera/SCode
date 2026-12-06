// Core SCode Engine - Unified Exports
export { Engine, type TurnOptions } from "./engine";
export type { Tool, ToolCall, ToolEffect, ToolSpec, ToolResult, ModelAdapter, ModelMessage, Goal, JournalEntry, EngineEvent } from "./contracts";
export { Journal, canonical } from "./journal";
export { ContextBuilder } from "./context";
export { compact, autoCompact } from "./compaction";
export type { PermissionLevel, PermissionRequest, ValidationOptions } from "./types";
export { registerTool, listTools, resolveTool } from "./tools/registry";
