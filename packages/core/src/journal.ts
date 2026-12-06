import type { Database } from "bun:sqlite";
import type {
  CheckpointEntry, EngineEvent, Goal, JsonObject, ModelMessage, Outcome, ToolCall, ToolEffect, ToolResult, ToolState, TurnState,
} from "./contracts.ts";

type Binding = string | number | null;
interface SessionRow {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  title: string;
  profile_id: string | null;
  goal: string | null;
  cursor: number;
}
interface TurnRow { id: string; session_id: string; state: TurnState; revision: number; lease_until: number }
export interface EvidenceRow {
  id: string;
  provider_call_id: string;
  name: string;
  effect: ToolEffect;
  state: ToolState;
  result: string | null;
}
interface ValueRow { value: string }

const leaseMs = 30000;
const active = "('queued','running','waiting_permission')";
const transitions: Partial<Record<TurnState, TurnState[]>> = {
  queued: ["running", "cancelled", "interrupted"],
  running: ["completed", "failed", "cancelled", "interrupted"],
};

function parse<T>(value: string): T { return JSON.parse(value) as T; }
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, entry]) => JSON.stringify(key) + ":" + canonical(entry)).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

export class Journal {
  constructor(private readonly db: Database) {}

  private get<T>(sql: string, ...bindings: Binding[]): T | null { return this.db.query<T, Binding[]>(sql).get(...bindings); }
  private all<T>(sql: string, ...bindings: Binding[]): T[] { return this.db.query<T, Binding[]>(sql).all(...bindings); }
  private write(sql: string, ...bindings: Binding[]) { return this.db.query<unknown, Binding[]>(sql).run(...bindings); }
  private atomic<T>(action: () => T): T { return this.db.transaction(action).immediate(); }

  session(id: string) {
    const row = this.get<SessionRow>("SELECT * FROM session WHERE id = ?", id);
    if (!row) throw new Error("Sesión no encontrada.");
    return { ...row, goal: row.goal ? parse<Goal>(row.goal) : null };
  }

  list(workspaceId: string) {
    return this.all<SessionRow>("SELECT * FROM session WHERE workspace_id = ? ORDER BY created_at DESC", workspaceId);
  }

  create(workspaceId: string, title: string, parentId: string | null = null) {
    const id = crypto.randomUUID();
    this.write("INSERT INTO session (id, workspace_id, parent_id, title, created_at) VALUES (?, ?, ?, ?, ?)",
      id, workspaceId, parentId, title, new Date().toISOString());
    return this.session(id);
  }

  fork(id: string, through?: number) {
    return this.atomic(() => {
      const original = this.session(id);
      this.requireIdle(id);
      if (this.report(id).some((row) => row.state === "outcome_unknown")) throw new Error("Concilia los efectos desconocidos antes de ramificar.");
      const branch = this.create(original.workspace_id, original.title, id);
      this.write("UPDATE session SET profile_id=?, goal=? WHERE id=?",
        original.profile_id, original.goal ? JSON.stringify(original.goal) : null, branch.id);
      const history = this.history(id);
      let limit = through ?? Number.MAX_SAFE_INTEGER;
      for (const [index, row] of history.entries()) {
        if (row.sequence > limit) break;
        const calls = row.value.role === "assistant" ? row.value.calls?.length ?? 0 : 0;
        if (calls && (history[index + calls]?.sequence ?? Infinity) > limit) {
          limit = row.sequence - 1;
          break;
        }
      }
      this.write("INSERT INTO message (session_id, turn_id, value) SELECT ?, turn_id, value FROM message "
        + "WHERE session_id=? AND sequence<=? ORDER BY sequence", branch.id, id, limit);
      return this.session(branch.id);
    });
  }

  requireIdle(id: string) {
    if (this.get("SELECT 1 FROM turn WHERE session_id = ? AND state IN " + active, id)) {
      throw new Error("La sesión tiene un turno activo. Ejecuta resume para recuperar un turno vencido.");
    }
  }

  private event(turn: TurnRow, type: string, payload: JsonObject, correlationId: string | null = null): EngineEvent {
    const cursor = this.get<{ cursor: number }>("UPDATE session SET cursor=cursor+1 WHERE id=? RETURNING cursor", turn.session_id);
    if (!cursor) throw new Error("La sesión desapareció.");
    const event: EngineEvent = {
      schemaVersion: 1, type, sessionId: turn.session_id, turnId: turn.id, sequence: cursor.cursor,
      revision: turn.revision, timestamp: new Date().toISOString(), correlationId, payload,
    };
    this.write("INSERT INTO event VALUES (?, ?, ?)", turn.session_id, event.sequence, JSON.stringify(event));
    return event;
  }

  private addMessage(turn: TurnRow, message: ModelMessage) {
    this.write("INSERT INTO message (session_id, turn_id, value) VALUES (?, ?, ?)", turn.session_id, turn.id, JSON.stringify(message));
  }

  private turn(id: string) {
    const row = this.get<TurnRow>("SELECT * FROM turn WHERE id = ?", id);
    if (!row) throw new Error("Turno no encontrado.");
    return row;
  }

  private current(id: string) {
    const row = this.turn(id);
    if (!transitions[row.state] || row.lease_until < Date.now()) throw new Error("La concesión del turno expiró.");
    return row;
  }

  private settlePending(turn: TurnRow) {
    for (const effect of this.all<EvidenceRow>("SELECT * FROM tool_effect WHERE turn_id=? AND result IS NULL ORDER BY rowid", turn.id)) {
      const unknown = effect.state === "executing" && effect.effect !== "read";
      const state = unknown ? "outcome_unknown" : "cancelled";
      const result: ToolResult = { ok: false, output: unknown
        ? "Efecto desconocido tras interrupción. Requiere conciliación humana antes de repetir."
        : "La herramienta no se completó antes de la interrupción." };
      this.write("UPDATE tool_effect SET state=?,result=? WHERE id=?", state, JSON.stringify(result), effect.id);
      this.addMessage(turn, { role: "tool", name: effect.name, callId: effect.provider_call_id, result });
      this.event(turn, "tool.recovered", { state }, effect.id);
    }
  }

  begin(id: string, profileId: string, goal?: Goal, followup?: string) {
    return this.atomic(() => {
      const session = this.session(id);
      const leased = this.get<TurnRow>("SELECT * FROM turn WHERE session_id=? AND state IN " + active, id);
      if (leased) {
        if (leased.lease_until >= Date.now()) throw new Error("La sesión tiene otro turno activo.");
        this.write("UPDATE turn SET state='interrupted',revision=revision+1 WHERE id=?", leased.id);
        this.settlePending(this.turn(leased.id));
        this.event(this.turn(leased.id), "turn.interrupted", { reason: "lease_expired" });
      }
      const selected = goal ?? session.goal;
      if (!selected) throw new Error("La sesión necesita un objetivo.");
      this.write("UPDATE session SET profile_id=?,goal=? WHERE id=?", profileId, JSON.stringify(selected), id);
      const turnId = crypto.randomUUID();
      this.write("INSERT INTO turn (id,session_id,state,lease_until,profile_id) VALUES (?,?,'queued',?,?)", turnId, id, Date.now() + leaseMs, profileId);
      const turn = this.turn(turnId);
      if (goal || followup) this.addMessage(turn, { role: "user", text: followup ?? selected.objective });
      return { turnId, goal: selected, event: this.event(turn, "turn.queued", { profileId }) };
    });
  }

  renew(id: string) {
    return this.write("UPDATE turn SET lease_until=? WHERE id=? AND lease_until>=? AND state IN " + active,
      Date.now() + leaseMs, id, Date.now()).changes === 1;
  }

  transition(id: string, next: TurnState, type: string, data: JsonObject = {}, outcome?: Outcome) {
    return this.atomic(() => {
      const turn = this.current(id);
      if (!transitions[turn.state]?.includes(next)) throw new Error("Transición de turno inválida.");
      const update = this.write("UPDATE turn SET state=?,revision=revision+1,outcome=? WHERE id=? AND revision=?",
        next, outcome ? JSON.stringify(outcome) : null, id, turn.revision);
      if (update.changes !== 1) throw new Error("El turno cambió concurrentemente.");
      const updated = this.turn(id);
      if (!transitions[next]) this.settlePending(updated);
      return this.event(updated, type, data);
    });
  }

  record(id: string, type: string, data: JsonObject, correlationId: string | null = null) {
    return this.atomic(() => this.event(this.current(id), type, data, correlationId));
  }

  messages(id: string): ModelMessage[] {
    return this.history(id).map(({ value }) => value);
  }

  modelHistory(id: string, profileId: string, textOnly: boolean): ModelMessage[] {
    return this.all<ValueRow & { profile_id: string | null }>("SELECT m.value,t.profile_id FROM message m LEFT JOIN turn t ON t.id=m.turn_id WHERE m.session_id=? ORDER BY m.sequence", id)
      .flatMap((row): ModelMessage[] => {
        const message = parse<ModelMessage>(row.value);
        if (!textOnly && row.profile_id === profileId) return [message];
        if (message.role === "assistant") {
          const calls = message.calls?.map(({ name, args }) => name + " " + JSON.stringify(args)).join("\n");
          const text = [message.text, calls && "Herramientas anteriores:\n" + calls].filter(Boolean).join("\n\n");
          return text ? [{ role: "assistant", text }] : [];
        }
        if (message.role === "tool") return [{ role: "assistant", text: "Resultado anterior de " + message.name + ": " + JSON.stringify(message.result) }];
        return [message];
      });
  }

  history(id: string) {
    return this.all<ValueRow & { sequence: number }>("SELECT sequence,value FROM message WHERE session_id=? ORDER BY sequence", id)
      .map(({ sequence, value }) => ({ sequence, value: parse<ModelMessage>(value) }));
  }

  events(id: string, after = 0): EngineEvent[] {
    return this.all<ValueRow>("SELECT value FROM event WHERE session_id=? AND sequence>? ORDER BY sequence", id, after)
      .map(({ value }) => parse<EngineEvent>(value));
  }

  assistant(id: string, reply: Extract<ModelMessage, {role:"assistant"}>, effects: ToolEffect[]) {
    return this.atomic(() => {
      const turn = this.current(id);
      this.addMessage(turn, reply);
      return (reply.calls ?? []).map((call, index) => {
        const effectId = crypto.randomUUID();
        const idempotencyKey = new Bun.CryptoHasher("sha256").update(canonical(call.args)).digest("hex");
        this.write("INSERT INTO tool_effect (id,turn_id,provider_call_id,name,input_digest,idempotency_key,effect,state) VALUES (?,?,?,?,?,?,?,'proposed')",
          effectId, id, call.id, call.name, idempotencyKey, idempotencyKey, effects[index] ?? "read");
        return { id: effectId, idempotencyKey, event: this.event(turn, "tool.proposed", { name: call.name, callId: call.id, idempotencyKey }, effectId) };
      });
    });
  }

  toolState(id: string, effectId: string, state: ToolState, type: string, data: JsonObject = {}) {
    return this.atomic(() => {
      const turn = this.current(id);
      if (state === "executing") {
        const conflict = this.get("SELECT 1 FROM tool_effect intended JOIN turn owner ON owner.id=intended.turn_id "
          + "JOIN session s ON s.id=owner.session_id JOIN session other ON other.workspace_id=s.workspace_id "
          + "JOIN turn previous ON previous.session_id=other.id JOIN tool_effect pending ON pending.turn_id=previous.id "
          + "WHERE intended.id=? AND intended.effect IN ('write','process','network') AND pending.id<>intended.id "
          + "AND pending.effect IN ('write','process','network') AND pending.state IN ('executing','outcome_unknown') LIMIT 1", effectId);
        if (conflict) throw new Error("Hay otro efecto activo o sin conciliar en este workspace.");
      }
      if (this.write("UPDATE tool_effect SET state=? WHERE id=? AND turn_id=? AND result IS NULL", state, effectId, id).changes !== 1) {
        throw new Error("Efecto no disponible.");
      }
      return this.event(turn, type, { ...data, state }, effectId);
    });
  }

  completeTool(id: string, effectId: string, call: ToolCall, state: ToolState, result: ToolResult) {
    return this.atomic(() => {
      const turn = this.current(id);
      if (this.write("UPDATE tool_effect SET state=?,result=? WHERE id=? AND turn_id=? AND result IS NULL",
        state, JSON.stringify(result), effectId, id).changes !== 1) throw new Error("El efecto ya fue registrado.");
      this.addMessage(turn, { role: "tool", callId: call.id, name: call.name, result });
      return this.event(turn, "tool.finished", { state, ok: result.ok, output: result.output }, effectId);
    });
  }

  checkpoint(id: string, effectId: string, entry: CheckpointEntry) {
    return this.atomic(() => {
      const turn = this.current(id);
      if (!this.get("SELECT 1 FROM tool_effect WHERE id=? AND turn_id=? AND state='executing'", effectId, id)) {
        throw new Error("El efecto no está ejecutándose.");
      }
      this.write("INSERT INTO checkpoint_entry (effect_id,value) VALUES (?,?)", effectId, JSON.stringify(entry));
      return this.event(turn, "checkpoint.created", { path: entry.path }, effectId);
    });
  }

  report(id: string, turnId?: string): EvidenceRow[] {
    return this.all<EvidenceRow>("SELECT t.* FROM tool_effect t JOIN turn r ON r.id=t.turn_id WHERE r.session_id=? "
      + "AND (? IS NULL OR r.id=?) ORDER BY t.rowid", id, turnId ?? null, turnId ?? null);
  }

  checkpoints(id: string, after = 0) {
    return this.all<ValueRow & {sequence:number}>("SELECT c.sequence,c.value FROM checkpoint_entry c JOIN tool_effect t ON t.id=c.effect_id "
      + "JOIN turn r ON r.id=t.turn_id WHERE r.session_id=? AND c.sequence>? AND t.state IN ('succeeded','outcome_unknown') ORDER BY c.sequence", id, after)
      .map(({ sequence, value }) => ({ sequence, entry: parse<CheckpointEntry>(value) }));
  }

  restore(id: string, after = 0) {
    // Get all checkpoints after the specified sequence
    const checkpoints = this.checkpoints(id, after);

    // Return the checkpoint entries for restoration
    return checkpoints.map(({ entry }) => entry);
  }

  // Enhanced restore method that can handle both files and conversation restoration
  restoreState(sessionId: string, mode: "files" | "conversation" | "both", sequence?: number) {
    this.requireIdle(sessionId);
    const checkpoints = mode === "conversation" ? [] : this.restore(sessionId, sequence);
    if (mode !== "files") {
      // Restore conversation by forking the session at the specified sequence
      if (sequence === undefined) throw new Error("Sequence required for conversation restoration");
      return { type: mode, checkpoints, session: this.fork(sessionId, sequence) };
    }
    return { type: mode, checkpoints };
  }

  reconcile(id: string, effectId: string, finding: string, applied = false) {
    return this.atomic(() => {
      this.requireIdle(id);
      const turn = this.get<TurnRow>("SELECT r.* FROM turn r JOIN tool_effect t ON t.turn_id=r.id "
        + "WHERE r.session_id=? AND t.id=? AND t.state='outcome_unknown'", id, effectId);
      if (!turn) throw new Error("Efecto desconocido no encontrado.");
      this.write("UPDATE tool_effect SET state=? WHERE id=?", applied ? "succeeded" : "failed", effectId);
      this.addMessage(turn, { role: "user", text: "Conciliación del propietario (" + effectId + "): " + finding });
      return this.event(turn, "tool.reconciled", { finding, applied }, effectId);
    });
  }
}
