import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { searchItems, terminalText } from "../apps/cli/src/tui.ts";
import { startTerminal } from "../packages/platform/src/process.ts";

test("La paleta filtra por nombre y función sin distinguir tildes", () => {
  const entries = [{ label: "/sessions · Abrir sesión", value: "sessions" }, { label: "/model · Elegir modelo", value: "model" }];
  expect(searchItems(entries, "sesion abrir")).toEqual(entries.slice(0, 1));
});

test("El texto del modelo no puede escribir secuencias de control en la TUI", () => {
  expect(terminalText("modelo\x1b[2J\x1b]0;otro título\x07\nlisto")).toBe("modelo\nlisto");
});

test("scode sin argumentos abre la TUI, Shift+Tab cambia agente y Ctrl+P abre la paleta", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "scode-tui-"));
  const entry = join(import.meta.dir, "..", "apps", "cli", "src", "index.ts");
  const decoder = new TextDecoder();
  let output = "";
  const terminal = startTerminal({
    argv: [process.execPath, "--no-env-file", entry], cwd, cols: 100, rows: 28, timeoutMs: 15000,
    env: { LOCALAPPDATA: cwd, XDG_DATA_HOME: cwd, HOME: cwd },
    onData(data) { output += decoder.decode(data, { stream: true }); },
  });
  async function observe(text: string, after = 0) {
    for (let tick = 0; tick < 100; tick++) {
      if (terminalText(output.slice(after)).includes(text)) return;
      await Bun.sleep(40);
    }
    throw new Error("Salida no encontrada: " + text + "\n" + terminalText(output.slice(-3500)));
  }
  try {
    await observe("Build  ·  Sin modelo");
    expect(terminalText(output)).toContain("#####   #####   #####");
    let start = output.length;
    terminal.write("\x1b[Z");
    await observe("Plan  ·  Sin modelo", start);
    start = output.length;
    terminal.write("\x1b[Z");
    await observe("Orquestador  ·  Sin modelo", start);
    start = output.length;
    terminal.write("\x10");
    await observe("/connect", start);
    start = output.length;
    terminal.write("abrir sesion");
    await observe("/sessions", start);
    terminal.write("\x03");
    await Bun.sleep(80);
    terminal.write("\x03");
    expect(await terminal.finished).toMatchObject({ exitCode: 0, stopReason: null });
  } finally {
    terminal.cancel();
    await terminal.finished;
    rmSync(cwd, { recursive: true, force: true });
  }
}, 18000);
