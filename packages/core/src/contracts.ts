export type Json = null | boolean | number | string | Json[] | JsonObject;
export interface JsonObject { [key: string]: Json }

export interface ToolCall { id: string; name: string; args: JsonObject }
export interface ToolResult { ok: boolean; output: Json }
export interface ToolSpec { name: string; description: string; schema: JsonObject }
export interface CheckpointEntry { path: string; before: string | null; afterHash: string | null; mode?: number }
export interface ToolContext {
  root: string;
  sessionId: string;
  signal: AbortSignal;
  checkpoint(entry: CheckpointEntry): void;
}
export type ToolEffect = "read" | "write" | "process" | "network" | "delegate";
export interface Tool extends ToolSpec {
  effect: ToolEffect;
  run(args: JsonObject, context: ToolContext): Promise<ToolResult>;
}

export type ModelMessage =
  | { role: "system"; text: string }
  | { role: "user"; text: string; attachments?: readonly {mimeType: string; data: string; name?: string}[] }
  | { role: "assistant"; text: string; calls?: ToolCall[]; native?: Json }
  | { role: "tool"; callId: string; name: string; result: ToolResult };
export type ModelDelta =
  | { type: "text"; text: string }
  | { type: "call"; call: ToolCall }
  | { type: "usage"; input: number; output: number }
  | { type: "end"; reason: "stop" | "tools" | "limit"; native?: Json };
export interface ModelAdapter {
  stream(messages: readonly ModelMessage[], tools: readonly ToolSpec[], signal: AbortSignal): AsyncIterable<ModelDelta>;
}

export interface Goal { objective: string; criteria: string[] }
export type OutcomeState = "achieved" | "partial" | "blocked" | "cancelled" | "failed" | "unverified";
export interface Outcome { status: OutcomeState; summary: string; evidence: string[] }
export type TurnState = "queued" | "running" | "waiting_permission" | "completed" | "failed" | "cancelled" | "interrupted";
export type TaskState = TurnState; // Uses same semantics as TurnState with parentTurnId
export type ToolState = "proposed" | "awaiting_permission" | "denied" | "ready" | "executing" | "succeeded" | "failed" | "cancelled" | "outcome_unknown";

export interface TaskRow {
  id: string;
  parent_turn_id: string;
  state: TaskState;
  tool_name: string;
  input_digest: string;
  idempotency_key: string;
  created_at: string;
  updated_at: string;
}
export interface EngineEvent {
  schemaVersion: 1;
  type: string;
  sessionId: string;
  turnId: string;
  sequence: number;
  revision: number;
  timestamp: string;
  correlationId: string | null;
  payload: JsonObject;
}

export function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
