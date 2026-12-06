import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext } from "../packages/core/src/contracts.ts";
import { hashBytes, type CheckpointEntry } from "../packages/tools/src/filesystem.ts";
import { createBrowserTools } from "../packages/tools/src/browser.ts";
import { gitTools } from "../packages/tools/src/git.ts";
import { restoreFiles, workspaceTools } from "../packages/tools/src/workspace.ts";

function workspace() {
  const directory = realpathSync.native(mkdtempSync(join(tmpdir(), "scode-workspace-")));
  const root = join(directory, "project");
  mkdirSync(root);
  const entries: CheckpointEntry[] = [];
  const context: ToolContext = {
    root, sessionId: "fixture", signal: new AbortController().signal,
    checkpoint(entry) { entries.push(entry); },
  };
  return { context, root, directory, entries, close: () => rmSync(directory, { recursive: true, force: true }) };
}

function tool(name: string) {
  return workspaceTools().find((entry) => entry.name === name)!;
}

test("H3: el registro de workspace y Git mantiene nombres únicos", () => {
  const tools = [...workspaceTools(), ...gitTools()];
  expect(new Set(tools.map(({ name }) => name)).size).toBe(tools.length);
  expect(gitTools()).toHaveLength(15);
  expect(tools.map(({ name }) => name)).toContain("run_command");
});

test("RC-13: files, globs and edits stay inside the workspace", async () => {
  const { root, directory, context, close } = workspace();
  try {
    const outside = join(directory, "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "note.txt"), "fuera");
    const child = join(root, "linked");
    symlinkSync(outside, child, process.platform === "win32" ? "junction" : "dir");
    await expect(tool("read_file").run({ path: "../outside/note.txt" }, context)).rejects.toThrow();
    await expect(tool("read_file").run({ path: "linked/note.txt" }, context)).rejects.toThrow();
    await expect(tool("apply_patch").run({
      path: "linked/new.txt", operation: "write", expectedHash: null, content: "no",
    }, context)).rejects.toThrow();
    writeFileSync(join(root, "one.txt"), "árbol");
    const listed = await tool("list_files").run({ glob: "**/*.txt" }, context);
    expect(listed.output).toMatchObject({ paths: [{ path: "one.txt", kind: "file" }] });
    const searched = await tool("search_text").run({ query: "árbol" }, context);
    expect(searched.output).toMatchObject({ matches: [{ path: "one.txt", line: 1, text: "árbol" }] });
  } finally {
    close();
  }
});

test("RC-07/08: checkpoint precedes edits and detects human changes", async () => {
  const { root, context, entries, close } = workspace();
  try {
    const path = join(root, "one.txt");
    writeFileSync(path, "primero\r\n");
    const expectedHash = hashBytes(Buffer.from("primero\r\n"));
    const patch = { path: "one.txt", operation: "replace", expectedHash, oldText: "primero", newText: "segundo" };
    await tool("apply_patch").run(patch, { ...context, checkpoint(entry) {
      expect(readFileSync(path, "utf8")).toBe("primero\r\n");
      context.checkpoint(entry);
    } });
    expect(readFileSync(path, "utf8")).toBe("segundo\r\n");
    await expect(tool("apply_patch").run(patch, context)).rejects.toThrow();
    writeFileSync(path, "edición humana");
    expect(restoreFiles(root, entries).conflicts).toHaveLength(1);
    expect(readFileSync(path, "utf8")).toBe("edición humana");
    writeFileSync(path, "segundo\r\n");
    expect(restoreFiles(root, entries)).toEqual({ restored: ["one.txt"], conflicts: [] });
    expect(readFileSync(path, "utf8")).toBe("primero\r\n");
  } finally {
    close();
  }
});

test("A-08: el navegador preserva límites de URL y control manual", async () => {
  const { context, root, close } = workspace();
  const browser = createBrowserTools(join(root, "chromium-inexistente"));
  const control = browser.tools[0]!;
  try {
    await expect(control.run({ action: "open", url: "file:///local" }, context)).rejects.toThrow("HTTP(S)");
    await expect(control.run({ action: "open", url: "https://usuario:secreto@example.org/" }, context)).rejects.toThrow("credenciales");
    expect(await control.run({ action: "pause" }, context)).toMatchObject({ output: { paused: true } });
    await expect(control.run({ action: "tabs" }, context)).rejects.toThrow("pausado");
    browser.resume();
    await expect(control.run({ action: "open", url: "https://example.org/" }, context)).rejects.toThrow("Chromium configurado");
  } finally {
    await browser.close();
    close();
  }
});

test.skipIf(process.env.SCODE_ACCEPTANCE_BROWSER !== "1")("A-08: Chromium visible exercises a local fixture and captures evidence", async () => {
  const { context, entries, close } = workspace();
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    fetch: () => new Response(`<button id="submit" onclick="document.querySelector('#output').textContent='enviado'">Enviar</button><p id="output">pendiente</p>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } }),
  });
  const browser = createBrowserTools();
  const control = browser.tools[0]!;
  try {
    expect(await control.run({ action: "open", url: server.url.href }, context)).toMatchObject({ ok: true });
    expect(await control.run({ action: "click", selector: "#submit" }, context)).toMatchObject({ ok: true });
    expect(await control.run({ action: "assert_text", selector: "#output", text: "enviado" }, context)).toMatchObject({ ok: true });
    expect(await control.run({ action: "screenshot", path: "fixture.jpg" }, context)).toMatchObject({ ok: true });
    expect(entries[0]?.path).toBe("fixture.jpg");
    expect(await control.run({ action: "pause" }, context)).toMatchObject({ ok: true, output: { paused: true } });
    await expect(control.run({ action: "inspect" }, context)).rejects.toThrow("pausado");
    browser.resume();
    expect(await control.run({ action: "inspect", selector: "#output" }, context)).toMatchObject({ ok: true });
  } finally {
    await browser.close();
    server.stop(true);
    close();
  }
}, 30_000);
