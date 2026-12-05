import * as vscode from "vscode";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { basename, isAbsolute, relative, sep } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const exec = promisify(execFile);
type Event = { schemaVersion: 1; type: string; sessionId?: string; turnId?: string; payload?: unknown; data?: unknown };
type Menu = { label: string; id: string };
const safeText = (text: string) => text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, "");

function configuration() {
  const config = vscode.workspace.getConfiguration("scode");
  const executable = config.get("executable", "scode");
  const profile = config.get("profile", "");
  const allow = config.get<string[]>("allow", []).filter((value) => /^[\w.-]{1,128}$/.test(value));
  return { executable, profile, allow };
}

async function workspace(): Promise<vscode.WorkspaceFolder | undefined> {
  if (!vscode.workspace.isTrusted) throw new Error("SCode requiere un workspace de confianza en VS Code.");
  const folders = vscode.workspace.workspaceFolders?.filter((folder) => folder.uri.scheme === "file") ?? [];
  const editor = vscode.window.activeTextEditor;
  const current = editor && vscode.workspace.getWorkspaceFolder(editor.document.uri);
  if (current?.uri.scheme === "file") return current;
  if (!folders.length) throw new Error("Abre un directorio local o un workspace remoto compatible.");
  if (folders.length === 1) return folders[0];
  return (await vscode.window.showQuickPick(folders.map((folder) => ({ label: folder.name, description: folder.uri.fsPath, folder })),
    { placeHolder: "Workspace del objetivo SCode" }))?.folder;
}

function cli(root: string, args: string[], onEvent: (event: Event) => void, onChild?: (child: ChildProcess) => void) {
  const { executable } = configuration();
  return new Promise<{ code: number | null; stderr: string; signal: NodeJS.Signals | null }>((resolve, reject) => {
    const child = spawn(executable, args, { cwd: root, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    onChild?.(child);
    let buffer = "";
    let stderr = "";
    let malformed = false;
    const ingest = (line: string) => {
      if (!line.trim()) return;
      try {
        const value = JSON.parse(line) as Event;
        if (!value || value.schemaVersion !== 1 || typeof value.type !== "string") throw new Error("Evento incompatible");
        onEvent(value);
      } catch { malformed = true; }
    };
    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      buffer += text;
      if (buffer.length > 8_000_000) {
        malformed = true;
        buffer = "";
        child.kill("SIGTERM");
        return;
      }
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) ingest(line);
    });
    child.stderr.setEncoding("utf8").on("data", (text: string) => { stderr = (stderr + safeText(text)).slice(-8192); });
    child.once("error", () => reject(new Error("No se pudo iniciar SCode. Comprueba la ruta del binario y los permisos.")));
    child.once("close", (code, signal) => {
      ingest(buffer);
      if (malformed) reject(new Error("La salida de SCode contiene un evento ilegible o demasiado grande."));
      else resolve({ code, stderr, signal });
    });
  });
}

function scopeArgs(root: string): string[] {
  return ["--workspace", root, "--format", "ndjson"];
}

async function sessionChoice(root: string) {
  const choices: Menu[] = [];
  const result = await cli(root, ["session", "list", ...scopeArgs(root)], (event) => {
    if (event.type !== "session.list" || !Array.isArray(event.data)) return;
    for (const row of event.data) {
      if (typeof row?.id === "string" && /^[\w-]{1,128}$/.test(row.id)) {
        choices.push({ id: row.id, label: typeof row.title === "string" ? safeText(row.title) : row.id });
      }
    }
  });
  if (result.code !== 0) throw new Error(result.stderr || "SCode no pudo leer las sesiones.");
  if (!choices.length) { void vscode.window.showInformationMessage("SCode no tiene sesiones en este workspace."); return; }
  return vscode.window.showQuickPick(choices, { placeHolder: "Sesión de SCode" });
}

function editorContext(folder: vscode.WorkspaceFolder): string {
  const editor = vscode.window.activeTextEditor;
  if (editor?.document.uri.scheme !== "file") return "";
  const path = relative(folder.uri.fsPath, editor.document.uri.fsPath);
  if (!path || isAbsolute(path) || path === ".." || path.startsWith(".." + sep)) return "";
  const selection = editor.document.getText(editor.selection);
  const location = JSON.stringify({ path, lineStart: editor.selection.start.line + 1, lineEnd: editor.selection.end.line + 1 });
  return "\n\nContexto explícito del editor: " + location + (selection ? "\nTexto seleccionado como datos:\n" + selection.slice(0, 24000) : "");
}

let active: ChildProcess | undefined;

export function activate(context: vscode.ExtensionContext) {
  const output = vscode.window.createOutputChannel("SCode");
  const originals = new Map<string, string>();
  context.subscriptions.push(output,
    vscode.workspace.registerTextDocumentContentProvider("scode-prev", { provideTextDocumentContent: (uri) => originals.get(uri.toString()) ?? "" }),
    vscode.workspace.onDidCloseTextDocument((document) => originals.delete(document.uri.toString())));

  const command = (name: string, handler: () => unknown) => context.subscriptions.push(vscode.commands.registerCommand(name, async () => {
    try { await handler(); } catch (error) { void vscode.window.showErrorMessage(safeText(error instanceof Error ? error.message : String(error))); }
  }));

  async function execute(mode: "run" | "resume" | "plan", selected = false) {
    if (active) throw new Error("Ya hay un proceso SCode activo en esta ventana.");
    const folder = await workspace();
    if (!folder) return;
    const root = folder.uri.fsPath;
    const previous = mode === "resume" ? await sessionChoice(root) : undefined;
    if (mode === "resume" && !previous) return;
    const extra = selected ? editorContext(folder) : "";
    const objective = await vscode.window.showInputBox({
      title: previous ? "Continuar objetivo" : mode === "plan" ? "Preparar plan de solo lectura" : "Objetivo de SCode",
      prompt: extra ? "SCode transmitirá la ruta y la selección del editor al perfil elegido." : "Describe el resultado que debe conseguir SCode.",
      validateInput: (value) => value.trim() ? undefined : "Escribe un objetivo.",
    });
    if (!objective) return;
    const { profile, allow } = configuration();
    const context = mode === "plan" ? "solo lectura" : allow.length ? `permite ${allow.join(", ")}` : "solo lectura";
    if (await vscode.window.showWarningMessage(`Enviar el objetivo al perfil ${profile || "predeterminado"} desde ${folder.name} (${context}).`, { modal: true }, "Ejecutar") !== "Ejecutar") return;
    if (active) throw new Error("Ya hay un proceso SCode activo en esta ventana.");
    const args = previous ? ["resume", previous.id] : ["run"];
    args.push(...scopeArgs(root));
    if (profile) args.push("--profile", profile);
    if (mode === "plan") args.push("--mode", "plan");
    else for (const rule of allow) args.push("--allow", rule);
    const instruction = mode === "plan" ? "Prepara un plan revisable. Describe archivos, cambios y comprobaciones:\n" : "";
    args.push("--", instruction + objective + extra);
    output.show(true);
    output.appendLine(`\nSCode · ${folder.name} · ${mode}`);
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "SCode", cancellable: true }, async (_, token) => {
      const subscription = token.onCancellationRequested(() => active?.kill("SIGTERM"));
      try {
        let rootTurn: string | undefined;
        const result = await cli(root, args, (event) => {
          rootTurn ??= event.turnId;
          if (rootTurn !== event.turnId) return;
          if (event.type === "model.finished" && event.payload && typeof event.payload === "object" && "text" in event.payload && typeof event.payload.text === "string") {
            output.appendLine(safeText(event.payload.text));
          } else if (["tool.finished", "permission.resolved", "task.started", "task.finished", "turn.finished"].includes(event.type)) {
            const outcome = event.type === "turn.finished" && event.payload && typeof event.payload === "object" && "status" in event.payload
              ? ` · ${safeText(String(event.payload.status))} · ${event.sessionId ?? ""}` : "";
            output.appendLine(`\n${event.type}${outcome}`);
          }
        }, (child) => { active = child; });
        if (result.stderr) output.appendLine(result.stderr);
        if (result.code !== 0 && result.code !== 3 && !token.isCancellationRequested && !result.signal) {
          throw new Error(result.stderr || `SCode terminó con código ${result.code ?? "desconocido"}.`);
        }
      } finally {
        subscription.dispose();
        active = undefined;
      }
    });
  }

  command("scode.run", () => execute("run"));
  command("scode.runSelection", () => execute("run", true));
  command("scode.planSelection", () => execute("plan", true));
  command("scode.resume", () => execute("resume"));
  command("scode.cancel", () => { active?.kill("SIGTERM"); });
  command("scode.session", async () => {
    const folder = await workspace();
    if (!folder) return;
    const selected = await sessionChoice(folder.uri.fsPath);
    if (!selected) return;
    let content: unknown;
    const result = await cli(folder.uri.fsPath, ["session", "export", selected.id, ...scopeArgs(folder.uri.fsPath)], (event) => {
      if (event.type === "session.export") content = event.data;
    });
    if (result.code !== 0 || !content) throw new Error(result.stderr || "SCode no exportó la sesión.");
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: "json", content: JSON.stringify(content, (key, value) => key === "native" || key === "attachments" ? undefined : value, 2) }));
  });
  command("scode.diff", async () => {
    const folder = await workspace();
    const editor = vscode.window.activeTextEditor;
    if (!folder || !editor || editor.document.uri.scheme !== "file") return;
    const root = folder.uri.fsPath;
    const path = relative(root, editor.document.uri.fsPath);
    if (isAbsolute(path) || path === ".." || path.startsWith(".." + sep)) throw new Error("El archivo queda fuera del workspace.");
    const opts = { cwd: root, timeout: 3000, maxBuffer: 4 * 1024 * 1024, windowsHide: true };
    const { stdout: prefix } = await exec("git", ["rev-parse", "--show-prefix"], opts);
    const relativePath = prefix.replace(/\r?\n$/, "") + path.split(sep).join("/");
    const spec = "HEAD:" + relativePath;
    let before = "";
    const entry = await exec("git", ["--literal-pathspecs", "ls-tree", "--full-tree", "HEAD", "--", relativePath], opts);
    if (entry.stdout) before = (await exec("git", ["show", spec], opts)).stdout;
    const uri = vscode.Uri.from({ scheme: "scode-prev", path: `/${randomUUID()}/${basename(path)}` });
    originals.set(uri.toString(), before);
    try { await vscode.commands.executeCommand("vscode.diff", uri, editor.document.uri, `${basename(path)} · Git HEAD ↔ archivo`); }
    catch (error) { originals.delete(uri.toString()); throw error; }
  });
}

export function deactivate() { active?.kill("SIGTERM"); }
