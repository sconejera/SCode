import { expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext } from "../packages/core/src/contracts.ts";
import { createTerminalTools } from "../packages/tools/src/terminal.ts";
import { terminalTools } from "../packages/tools/src/terminal-tool.ts";

test("H3-TERMINAL-01: PTY nativa con salida, lectura, estado y cierre", async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "scode-pty-")));
  const runtime = createTerminalTools();
  const terminal = runtime.tools[0]!;
  const context: ToolContext = { root, sessionId: "pty-fixture", signal: new AbortController().signal, checkpoint() {} };
  try {
    expect(terminalTools().map(({ name }) => name)).toEqual([
      "terminal_create", "terminal_write", "terminal_resize", "terminal_signal", "terminal_info", "terminal_list", "terminal_close", "terminal_kill_tree",
    ]);
    const opened = await terminal.run({ action: "open", program: process.execPath,
      argv: ["--no-env-file", join(import.meta.dir, "fixtures", "process.ts"), "pty"], cols: 80, rows: 24 }, context);
    const id = (opened.output as { id: string }).id;
    expect(await terminal.run({ action: "list" }, context)).toMatchObject({ output: [{ id, cols: 80, rows: 24 }] });
    expect(await terminal.run({ action: "resize", id, cols: 100, rows: 40 }, context)).toMatchObject({ ok: true });
    expect(await terminal.run({ action: "info", id }, context)).toMatchObject({ output: { id, cols: 100, rows: 40 } });
    async function waitFor(marker: string) {
      for (let attempt = 0; attempt < 120; attempt++) {
        const { output } = await terminal.run({ action: "read", id }, context);
        if ((output as { output: string }).output.includes(marker)) return;
        await Bun.sleep(25);
      }
      throw new Error("No se observó " + marker + " en la PTY.");
    }
    await waitFor("READY");
    expect(await terminal.run({ action: "send", id, data: "r" }, context)).toMatchObject({ ok: true });
    await waitFor("SIZE=100x40");
    expect(await terminal.run({ action: "signal", id, signal: "SIGINT" }, context)).toMatchObject({ ok: true });
    await waitFor("CONTROL_C");
    await expect(terminal.run({ action: "info", id }, { ...context, sessionId: "otra-sesion" })).rejects.toThrow();
    expect(await terminal.run({ action: "close", id }, context)).toMatchObject({ ok: true });
    expect(await terminal.run({ action: "list" }, context)).toMatchObject({ output: [] });
  } finally {
    await runtime.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 20_000);
