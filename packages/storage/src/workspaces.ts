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
];

export function openWorkspaceStore(directory: string): WorkspaceStore {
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
