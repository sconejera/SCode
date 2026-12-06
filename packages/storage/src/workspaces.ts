import { Database } from "bun:sqlite";
import { closeSync, lstatSync, mkdirSync, openSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";

export interface Workspace {
  id: string;
  root: string;
  createdAt: string;
}

export interface WorkspaceStore {
  register(root: string): Workspace;
  get(id: string): Workspace | null;
  inspect(): { version: number; journalMode: string; foreignKeys: boolean };
  close(): void;
}

const migrations = [
  `CREATE TABLE workspace (
     id TEXT PRIMARY KEY NOT NULL,
     root TEXT NOT NULL UNIQUE,
     created_at TEXT NOT NULL
   ) STRICT`,
  `CREATE TABLE session (
     id TEXT PRIMARY KEY NOT NULL,
     workspace_id TEXT NOT NULL REFERENCES workspace(id),
     parent_id TEXT REFERENCES session(id),
     title TEXT NOT NULL,
     created_at TEXT NOT NULL,
     profile_id TEXT,
     goal TEXT,
     cursor INTEGER NOT NULL DEFAULT 0
   ) STRICT;
   CREATE INDEX session_workspace ON session(workspace_id, created_at);
   CREATE TABLE turn (
     id TEXT PRIMARY KEY NOT NULL,
     session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
     state TEXT NOT NULL,
     lease_until INTEGER NOT NULL,
     revision INTEGER NOT NULL DEFAULT 0,
     outcome TEXT
   ) STRICT;
   CREATE UNIQUE INDEX active_turn ON turn(session_id)
     WHERE state IN ('queued', 'running', 'waiting_permission');
   CREATE TABLE event (
     session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
     sequence INTEGER NOT NULL,
     value TEXT NOT NULL,
     PRIMARY KEY(session_id, sequence)
   ) STRICT;
   CREATE TABLE message (
     sequence INTEGER PRIMARY KEY,
     session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
     turn_id TEXT REFERENCES turn(id) ON DELETE SET NULL,
     value TEXT NOT NULL
   ) STRICT;
   CREATE INDEX message_session ON message(session_id, sequence);
   CREATE TABLE tool_effect (
     id TEXT PRIMARY KEY NOT NULL,
     turn_id TEXT NOT NULL REFERENCES turn(id) ON DELETE CASCADE,
     provider_call_id TEXT NOT NULL,
     name TEXT NOT NULL,
     input_digest TEXT NOT NULL,
     idempotency_key TEXT NOT NULL,
     effect TEXT NOT NULL,
     state TEXT NOT NULL,
     result TEXT
   ) STRICT;
   CREATE INDEX tool_effect_turn ON tool_effect(turn_id);
   CREATE TABLE checkpoint_entry (
     sequence INTEGER PRIMARY KEY,
     effect_id TEXT NOT NULL REFERENCES tool_effect(id) ON DELETE CASCADE,
     value TEXT NOT NULL
   ) STRICT;
   CREATE INDEX checkpoint_effect ON checkpoint_entry(effect_id);
   CREATE TABLE agent_task (
     id TEXT PRIMARY KEY NOT NULL,
     parent_turn_id TEXT NOT NULL REFERENCES turn(id) ON DELETE CASCADE,
     tool_name TEXT NOT NULL,
     input_digest TEXT NOT NULL,
     idempotency_key TEXT NOT NULL UNIQUE,
     before_digest TEXT,
     after_digest TEXT,
     state TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   ) STRICT;
   CREATE INDEX agent_task_turn ON agent_task(parent_turn_id);
   CREATE INDEX agent_task_state ON agent_task(state);`,
  `CREATE TABLE shared_session (
     digest TEXT PRIMARY KEY NOT NULL,
     session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   ) STRICT;
   CREATE TABLE routine (
     id TEXT PRIMARY KEY NOT NULL,
     workspace_id TEXT NOT NULL REFERENCES workspace(id),
     objective TEXT NOT NULL,
     interval_ms INTEGER NOT NULL,
     next_due INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX routine_due ON routine(workspace_id, next_due);`,
  `ALTER TABLE turn ADD COLUMN profile_id TEXT;
   UPDATE turn SET lease_until=0 WHERE state='waiting_permission';`,
];

export function openState(directory: string): WorkspaceStore & { db: Database } {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(realpathSync.native(directory), "state.sqlite");
  try {
    closeSync(openSync(path, "wx", 0o600));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  for (const file of [path, `${path}-wal`, `${path}-shm`, `${path}-journal`]) {
    const entry = lstatSync(file, { throwIfNoEntry: false });
    if (entry && !entry.isFile()) throw new Error(`Ruta SQLite incompatible: ${file}.`);
  }

  const db = new Database(path, { strict: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("PRAGMA synchronous = FULL");
    const version = db.query<{ user_version: number }, []>("PRAGMA user_version");
    const readCompatibleVersion = () => {
      const installed = version.get()?.user_version ?? 0;
      if (installed < 0 || installed > migrations.length) {
        throw new Error(`Versión de base de datos incompatible: ${installed}.`);
      }
      return installed;
    };
    readCompatibleVersion();
    const journalMode = db.query<{ journal_mode: string }, []>("PRAGMA journal_mode = WAL").get();
    if (journalMode?.journal_mode !== "wal") throw new Error("SQLite no pudo activar WAL.");

    db.transaction(() => {
      const installed = readCompatibleVersion();
      for (const [offset, migration] of migrations.slice(installed).entries()) {
        db.exec(migration);
        db.exec(`PRAGMA user_version = ${installed + offset + 1}`);
      }
      if (!db.query("SELECT 1 FROM pragma_table_info('tool_effect') WHERE name='idempotency_key'").get()) {
        db.exec("ALTER TABLE tool_effect ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT ''");
      }
    }).immediate();

    const foreignKeys = db.query<{ foreign_keys: number }, []>("PRAGMA foreign_keys");
    const get = db.query<Workspace, [string]>(
      "SELECT id, root, created_at AS createdAt FROM workspace WHERE id = ?",
    );
    const getByRoot = db.query<Workspace, [string]>(
      "SELECT id, root, created_at AS createdAt FROM workspace WHERE root = ?",
    );
    const insert = db.query<never, [string, string, string]>(
      "INSERT INTO workspace (id, root, created_at) VALUES (?, ?, ?) ON CONFLICT(root) DO NOTHING",
    );
    const register = db.transaction((root: string) => {
      insert.run(crypto.randomUUID(), root, new Date().toISOString());
      const workspace = getByRoot.get(root);
      if (!workspace) throw new Error("No se pudo guardar el workspace.");
      return workspace;
    });

    return {
      db,
      register(path) {
        const root = realpathSync.native(path);
        if (!statSync(root).isDirectory()) throw new Error("El workspace debe ser un directorio.");
        return register.immediate(root);
      },
      get: (id) => get.get(id),
      inspect: () => ({
        version: version.get()?.user_version ?? 0,
        journalMode: journalMode.journal_mode,
        foreignKeys: foreignKeys.get()?.foreign_keys === 1,
      }),
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

export function openWorkspaceStore(directory: string): WorkspaceStore {
  return openState(directory);
}
