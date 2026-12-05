#!/usr/bin/env bun
import { dataDirectory } from "@scode/platform/data-dir";
import { probeTerminal, runWindowsJob, terminalProbeHealthy, windowsJobArgument } from "@scode/platform/process";
import { openWorkspaceStore } from "@scode/storage";
import manifest from "../package.json";
import { developerCommand } from "./developer.ts";
import { serveCommand } from "./server.ts";

const help = `SCode CLI

  scode --help
  scode --version
  scode doctor [--terminal] [--data-dir <ruta>] [--format <formato>]
  scode workspace open <ruta> [--data-dir <ruta>] [--format <formato>]
  scode profile <list|set|catalog|probe|key> [perfil o archivo]
  scode profile connect [amazon-bedrock]
  scode run [objetivo] [--profile <id>] [--workspace <ruta>] [--format <formato>]
  scode resume <sesión> [instrucción] [--profile <id>]
  scode chat <mensaje> [--profile <id>]
  scode session <list|export|fork|checkpoints|restore|reconcile> [sesión]
  scode skill <list|show|install|disable|export> [id o ruta]
  scode experience <list|search|promote|rollback|helpful|unhelpful> [id]
  scode serve [--workspace <ruta>] [--profile <id>] [--port <puerto>]

doctor comprueba SQLite. --terminal ejecuta un comando de diagnóstico en una PTY.
workspace open registra un directorio local en el almacén de SCode.
Los formatos disponibles son text, json y ndjson.`;

type Format = "text" | "json" | "ndjson";

function parseOptions(args: string[], allowTerminal: boolean) {
  let format: Format = "text";
  let directory: string | undefined;
  let terminal = false;
  const seen = new Set<string>();
  for (let index = 0; index < args.length; index++) {
    const option = args[index]!;
    if (seen.has(option)) throw new Error(`Opción repetida: ${option}`);
    seen.add(option);
    switch (option) {
      case "--terminal":
        if (!allowTerminal) throw new Error("--terminal requiere el comando doctor.");
        terminal = true;
        break;
      case "--data-dir": {
        const value = args[++index];
        if (!value?.trim() || value.startsWith("--")) throw new Error("Falta la ruta de --data-dir.");
        directory = value;
        break;
      }
      case "--format": {
        const value = args[++index];
        if (value !== "text" && value !== "json" && value !== "ndjson") {
          throw new Error("--format requiere text, json o ndjson.");
        }
        format = value;
        break;
      }
      default:
        throw new Error(`Opción desconocida: ${option}`);
    }
  }
  return { format, directory, terminal };
}

function output(format: Format, type: string, data: object, text: string): void {
  if (format === "text") {
    console.log(text);
    return;
  }
  console.log(JSON.stringify({ schemaVersion: 1, type, data }, null, format === "json" ? 2 : undefined));
}

async function main(args: string[]): Promise<number> {
  if (args.length === 0 || (args.length === 1 && ["--help", "-h"].includes(args[0]!))) {
    console.log(help);
    return 0;
  }
  if (args.length === 1 && args[0] === "--version") {
    console.log(manifest.version);
    return 0;
  }
  if (["run", "resume", "chat", "profile", "session", "skill", "experience"].includes(args[0] ?? "")) {
    try { return await developerCommand(args); }
    catch (error) {
      console.error(`SCode: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }
  }
  if (args[0] === "serve") {
    try { return await serveCommand(args.slice(1)); }
    catch (error) {
      console.error(`SCode: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }
  }

  const doctor = args[0] === "doctor";
  let options: ReturnType<typeof parseOptions>;
  try {
    if (!doctor && !(args[0] === "workspace" && args[1] === "open" && args[2]?.trim() && !args[2].startsWith("--"))) {
      throw new Error("Comando o ruta inválidos. Consulta scode --help.");
    }
    options = parseOptions(args.slice(doctor ? 1 : 3), doctor);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }

  const cancel = new AbortController();
  let cancellationCode = 0;
  const interrupt = () => { cancellationCode = 130; cancel.abort(); };
  const terminate = () => { cancellationCode = 143; cancel.abort(); };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", terminate);
  try {
    const directory = dataDirectory(options.directory);
    const store = openWorkspaceStore(directory);
    try {
      if (!doctor) {
        const workspace = store.register(args[2]!);
        output(options.format, "workspace.opened", workspace, `Workspace ${workspace.id}\n${JSON.stringify(workspace.root)}`);
        return 0;
      }

      const sqlite = store.inspect();
      const pty = options.terminal ? await probeTerminal(process.cwd(), cancel.signal) : undefined;
      const healthy = sqlite.version > 0 && sqlite.foreignKeys && sqlite.journalMode === "wal"
        && (!pty || terminalProbeHealthy(pty));
      output(options.format, "doctor.result", {
        scode: manifest.version, bun: Bun.version, platform: process.platform, arch: process.arch,
        standalone: Bun.isStandaloneExecutable, directory, sqlite, pty, healthy,
      }, [
        `SCode ${manifest.version} · Bun ${Bun.version} · ${process.platform}/${process.arch}`,
        `SQLite ${sqlite.journalMode} · esquema ${sqlite.version} · claves foráneas ${sqlite.foreignKeys ? "activas" : "inactivas"}`,
        `Datos: ${JSON.stringify(directory)}`,
        ...(pty ? [`PTY: código ${pty.exitCode ?? "desconocido"}, marcador ${pty.markerSeen ? "recibido" : "ausente"}, flujo ${pty.outputDrained ? "completo" : "incompleto"}`] : []),
        healthy ? "Diagnóstico correcto." : "Diagnóstico fallido.",
      ].join("\n"));
      return cancellationCode || (healthy ? 0 : 1);
    } finally {
      store.close();
    }
  } catch (error) {
    console.error(`SCode: ${error instanceof Error ? error.message : String(error)}`);
    return cancellationCode || 1;
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", terminate);
  }
}

const args = process.argv.slice(2);
process.exitCode = Bun.isStandaloneExecutable && process.platform === "win32" && args[0] === windowsJobArgument
  ? await runWindowsJob(args.slice(1))
  : await main(args);
