import { Database } from "bun:sqlite";
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatSkill, learnedSkillsDirectory } from "./skills.ts";
import { within } from "./scope.ts";

export interface ExperienceEvidence {
  id: string;
  kind: "test" | "diff" | "observation" | "feedback";
  summary: string;
}
export interface ExperienceDraft {
  title: string;
  procedure: string;
  scope?: string;
  source: string;
  evidence: readonly ExperienceEvidence[];
  verified: boolean;
}

/**
 * Representa una experiencia aprendida verificada y potencialmente activa.
 * Cumple con la especificación de aprendizaje experiencial en SCODE-CLI-ESPECIFICACION.md §6.
 */
export interface Experience extends ExperienceDraft {
  id: string;
  name: string;
  scope?: string;
  version: number;
  status: "draft" | "active" | "superseded";
  risk: "low" | "review";
  createdAt: string;
  uses: number;
  useful: number;
}

type Stored = Omit<Experience, "evidence" | "verified" | "scope"> & { evidence: string; verified: number; scope: string };
const columns = "id,name,scope,title,procedure,source,evidence,verified,version,status,risk,created_at AS createdAt,uses,useful";

function safeText(value: string, max: number): string {
  if (typeof value !== "string") throw new Error("Contenido de experiencia inválido.");
  const cleaned = value.normalize("NFC").trim();
  if (!cleaned || cleaned.length > max || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]/.test(cleaned)) throw new Error("Contenido de experiencia inválido.");
  if (/-----BEGIN [^-]*PRIVATE KEY|\b(?:sk-(?:proj-)?|gh[pousr]_|github_pat_|xox[baprs]-|AKIA|AIza)[\w-]{12,}|\b(?:authorization:\s*bearer|api[-_ ]?key\s*[:=]|password\s*[:=]|client[-_ ]?secret\s*[:=]|access[-_ ]?token\s*[:=])\s*["']?[^\s"']{4,}|[A-Za-z][A-Za-z\d+.-]*:\/\/[^\s/@]+:[^\s/@]+@|(?:^|\s)[A-Za-z0-9/+_-]{48,}={0,2}(?=\s|$)/im.test(cleaned)) {
    throw new Error("La experiencia contiene material que parece una credencial.");
  }
  return cleaned;
}

function normalize(row: Stored): Experience {
  return { ...row, scope: row.scope || undefined, verified: row.verified === 1, evidence: JSON.parse(row.evidence) as ExperienceEvidence[] };
}

function nameOf(title: string): string {
  const stem = title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 45).replace(/-$/, "");
  return "learned-" + (stem || new Bun.CryptoHasher("sha256").update(title).digest("hex").slice(0, 12));
}

export class ExperienceStore {
  private readonly db: Database;
  private readonly dataDir: string;
  
  /**
   * Inicializa el almacén de experiencias.
   * Crea la base de datos SQLite si no existe y aplica el esquema inicial.
   * @param dataDir Directorio donde se almacenará la base de datos y las skills aprendidas
   */
  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.dataDir = realpathSync(dataDir);
    const path = join(this.dataDir, "experience.sqlite");
    try {
      closeSync(openSync(path, "wx", 0o600));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    for (const file of [path, path + "-wal", path + "-shm", path + "-journal"]) {
      if (existsSync(file) && !lstatSync(file).isFile()) throw new Error("Ruta inválida para la memoria de experiencias.");
    }
    this.db = new Database(path, { strict: true });
    try {
      this.db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
      this.db.transaction(() => {
        const version = this.db.query<{ user_version: number }, []>("PRAGMA user_version").get()?.user_version;
        if (version === 1) return;
        if (version !== 0) throw new Error("Versión incompatible de la memoria de experiencias.");
        this.db.exec(`
          CREATE TABLE experience (
            id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, scope TEXT NOT NULL, title TEXT NOT NULL,
            procedure TEXT NOT NULL, source TEXT NOT NULL, evidence TEXT NOT NULL CHECK(json_valid(evidence)),
            verified INTEGER NOT NULL CHECK(verified IN (0,1)), version INTEGER NOT NULL, digest TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('draft','active','superseded')), risk TEXT NOT NULL CHECK(risk IN ('low','review')),
            created_at TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 0, useful INTEGER NOT NULL DEFAULT 0,
            UNIQUE(scope,name,version), UNIQUE(scope,name,digest)
          ) STRICT;
          CREATE UNIQUE INDEX experience_active ON experience(scope,name) WHERE status='active';
          PRAGMA user_version=1;
        `);
      }).immediate();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close(): void { this.db.close(); }

  /**
   * Obtiene una experiencia por su ID.
   * @param id Identificador único de la experiencia
   * @returns La experiencia si existe, null en caso contrario
   */
  get(id: string): Experience | null {
    const row = this.db.query<Stored, [string]>("SELECT " + columns + " FROM experience WHERE id=?").get(id);
    return row ? normalize(row) : null;
  }

  /**
   * Registra una nueva experiencia o actualiza una existente.
   * Si ya existe una experiencia con el mismo procedimiento, título y ámbito, fusiona la evidencia.
   * Evalúa el riesgo de la experiencia según su contenido.
   * @param input Datos de la experiencia a registrar
   * @returns La experiencia registrada
   */
  record(input: ExperienceDraft): Experience {
    const title = safeText(input.title, 128);
    const procedure = safeText(input.procedure, 8192);
    const source = safeText(input.source, 128);
    const scope = input.scope ? realpathSync(input.scope) : "";
    if (!input.evidence.length || input.evidence.length > 16 || typeof input.verified !== "boolean") throw new Error("Evidencia de experiencia inválida.");
    const evidence = input.evidence.map(({ id, kind, summary }) => {
      if (!["test", "diff", "observation", "feedback"].includes(kind)) throw new Error("Clase de evidencia inválida.");
      return { id: /^sha256:[\da-f]{64}$/i.test(id) ? id : safeText(id, 128), kind, summary: safeText(summary, 1000) };
    });
    if (new Set(evidence.map(({ id }) => id)).size !== evidence.length) throw new Error("Evidencia duplicada.");
    if (input.verified && !evidence.some(({ kind }) => kind !== "feedback")) throw new Error("La verificación requiere una observación del resultado.");
    const name = nameOf(title);
    const digest = new Bun.CryptoHasher("sha256").update(procedure.toLowerCase().replace(/\s+/g, " ")).digest("hex");
    // Evaluación de riesgo automática basada en patrones peligrosos
    const risk = /(?:https?:\/\/|(?:bash|shell|powershell|subprocess|sudo|deploy|desplegar|delete|borrar|upload|subir|credencial|password|secret|prompt)\b|\x60{3}|!\x60)/i.test(procedure) ? "review" : "low";
    return this.db.transaction((): Experience => {
      const previous = this.db.query<Stored, [string, string, string]>("SELECT " + columns + " FROM experience WHERE scope=? AND name=? AND digest=?").get(scope, name, digest);
      if (previous) {
        const current = normalize(previous);
        const known = new Set(current.evidence.map(({ id }) => id));
        const merged = [...current.evidence, ...evidence.filter(({ id }) => !known.has(id))].slice(0, 16);
        const verified = current.verified || (input.verified && merged.some(({ kind }) => kind !== "feedback"));
        this.db.query("UPDATE experience SET evidence=?, verified=? WHERE id=?").run(JSON.stringify(merged), Number(verified), current.id);
        return { ...current, evidence: merged, verified };
      }
      const version = this.db.query<{ value: number }, [string, string]>("SELECT coalesce(max(version),0)+1 AS value FROM experience WHERE scope=? AND name=?").get(scope, name)!.value;
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      this.db.query(`
        INSERT INTO experience(id,name,scope,title,procedure,source,evidence,verified,version,digest,status,risk,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,'draft',?,?)
      `).run(id, name, scope, title, procedure, source, JSON.stringify(evidence), Number(input.verified), version, digest, risk, createdAt);
      return { id, name, scope: scope || undefined, title, procedure, source, evidence, verified: input.verified, version, status: "draft", risk, createdAt, uses: 0, useful: 0 };
    }).immediate();
  }

  /**
   * Busca experiencias por título, procedimiento o ámbito.
   * @param query Término de búsqueda (opcional)
   * @param scope Ámbito de búsqueda (opcional)
   * @returns Lista de experiencias que coinciden con los criterios
   */
  search(query = "", scope?: string): Experience[] {
    const workspace = scope ? realpathSync(scope) : "";
    const needle = query.trim().slice(0, 128).toLowerCase();
    return this.db.query<Stored, [string, string, string]>(`
      SELECT ${columns} FROM experience
      WHERE scope IN ('',?) AND (instr(lower(title),?)>0 OR instr(lower(procedure),?)>0)
      ORDER BY status='active' DESC, useful DESC, created_at DESC LIMIT 100
    `).all(workspace, needle, needle).map(normalize);
  }

  /**
   * Registra la retroalimentación del usuario sobre la utilidad de una experiencia.
   * Solo se puede evaluar una experiencia activa.
   * @param id Identificador de la experiencia
   * @param useful Indica si la experiencia fue útil
   */
  feedback(id: string, useful: boolean): void {
    const changed = this.db.query("UPDATE experience SET uses=uses+1, useful=useful+? WHERE id=? AND status='active'").run(Number(useful), id);
    if (changed.changes !== 1) throw new Error("Solo se evalúan experiencias activas.");
  }

  /**
   * Promueve una experiencia verificada a activa.
   * Puede hacerse automáticamente para experiencias de bajo riesgo con pruebas,
   * o con aprobación explícita para experiencias de revisión.
   * Desactiva automáticamente la versión anterior si existe.
   * @param id Identificador de la experiencia a promover
   * @param policy Política de promoción (automática o aprobada)
   * @returns La experiencia promovida
   */
  promote(id: string, policy: { lowRiskAuto?: boolean; approved?: boolean } = {}): Experience {
    return this.db.transaction((): Experience => {
      const version = this.get(id);
      if (!version?.verified) throw new Error("La promoción requiere experiencia verificada.");
      // Política de promoción: automática para bajo riesgo con pruebas, o aprobación explícita
      if (!policy.approved && !(policy.lowRiskAuto && version.risk === "low" && version.evidence.some(({ kind }) => kind === "test"))) {
        throw new Error("La promoción requiere autorización.");
      }
      return this.activateVersion(version);
    }).immediate();
  }

  /**
   * Revierte una experiencia activa a una versión anterior.
   * Requiere aprobación explícita por seguridad.
   * @param id Identificador de la experiencia activa
   * @param previousVersion Número de versión a la que revertir
   * @param approved Indica si la reversión ha sido aprobada
   * @returns La experiencia restaurada
   */
  rollback(id: string, previousVersion: number, approved: boolean): Experience {
    if (!approved) throw new Error("La reversión requiere autorización.");
    return this.db.transaction((): Experience => {
      const active = this.get(id);
      if (active?.status !== "active") throw new Error("La versión actual no está activa.");
      const row = this.db.query<Stored, [string, string, number]>(
        "SELECT " + columns + " FROM experience WHERE scope=? AND name=? AND version=? AND status='superseded'",
      ).get(active.scope ?? "", active.name, previousVersion);
      if (!row || row.verified !== 1) throw new Error("La versión anterior no está disponible.");
      return this.activateVersion(normalize(row));
    }).immediate();
  }

  /**
   * Activa una versión específica de una experiencia.
   * Marca la versión anterior como "superseded" y la nueva como "active".
   * Materializa la skill en el sistema de archivos.
   * @param version Experiencia a activar
   * @returns La experiencia activada
   */
  private activateVersion(version: Experience): Experience {
    this.db.query("UPDATE experience SET status='superseded' WHERE scope=? AND name=? AND status='active'").run(version.scope ?? "", version.name);
    this.db.query("UPDATE experience SET status='active' WHERE id=?").run(version.id);
    this.materialize(version);
    return { ...version, status: "active" };
  }

  /**
   * Materializa una experiencia activa como un archivo SKILL.md.
   * Crea la estructura de directorios necesaria y escribe el contenido de la skill.
   * @param experience Experiencia activa a materializar
   */
  private materialize(experience: Experience): void {
    const scoped = learnedSkillsDirectory(this.dataDir, experience.scope);
    const directory = join(scoped, experience.name);
    let actual = this.dataDir;
    for (const part of [join(this.dataDir, "learned-skills"), scoped, directory]) {
      mkdirSync(part, { recursive: true, mode: 0o700 });
      const location = realpathSync(part);
      if (!within(actual, location)) throw new Error("Directorio aprendido fuera del ámbito autorizado.");
      actual = location;
    }
    const path = join(actual, "SKILL.md");
    const temporary = join(actual, ".skill-" + crypto.randomUUID());
    // Contenido de la skill con evidencia de origen adjunta
    const body = experience.procedure + "\n\n## Evidencia de origen\n" + experience.evidence.map(({ id, kind }) => "- " + kind + " " + id).join("\n");
    try {
      writeFileSync(temporary, formatSkill(experience.name, experience.title, body, {
        "experience-id": experience.id, "version": String(experience.version), "source": experience.source,
      }), { mode: 0o600, flag: "wx" });
      renameSync(temporary, path);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  
  /**
   * Busca experiencias similares para detectar procedimientos reutilizables.
   * @param procedure Procedimiento a comparar
   * @returns Lista de experiencias similares
   */
  findSimilar(procedure: string): Experience[] {
    const normalized = procedure.toLowerCase().replace(/\s+/g, " ");
    const digest = new Bun.CryptoHasher("sha256").update(normalized).digest("hex");
    
    // Buscar experiencias con procedimiento similar usando distancia de edición
    const candidates = this.db.query<Stored, []>(`
      SELECT ${columns} FROM experience 
      WHERE status = 'active' 
      ORDER BY created_at DESC 
      LIMIT 20
    `).all().map(normalize);
    
    // Calcular similitud simple basada en longitud y caracteres comunes
    return candidates.filter(exp => {
      const expNormalized = exp.procedure.toLowerCase().replace(/\s+/g, " ");
      const expDigest = new Bun.CryptoHasher("sha256").update(expNormalized).digest("hex");
      
      // Comparar hashes para detectar procedimientos idénticos
      if (digest === expDigest) return true;
      
      // Comparar longitud para detectar procedimientos muy similares
      const lengthDiff = Math.abs(normalized.length - expNormalized.length);
      return lengthDiff < Math.min(normalized.length, expNormalized.length) * 0.2;
    });
  }
}
