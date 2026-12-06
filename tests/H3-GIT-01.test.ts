import { expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext } from "../packages/core/src/contracts.ts";
import { gitTools } from "../packages/tools/src/git.ts";

test("H3-GIT-01: Git directo conserva estado, Unicode, índice, diff y commit", async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "scode-git-")));
  const registered = new Map(gitTools().map((tool) => [tool.name, tool]));
  const context: ToolContext = { root, sessionId: "git-fixture", signal: new AbortController().signal, checkpoint() {} };
  try {
    expect(registered.size).toBe(15);
    for (const args of [["-c", "init.defaultBranch=main", "init"], ["config", "user.name", "SCode Test"],
      ["config", "user.email", "test@example.invalid"], ["config", "commit.gpgsign", "false"]]) {
      expect(Bun.spawnSync(["git", ...args], { cwd: root }).exitCode).toBe(0);
    }
    const name = "archivo ñ.txt";
    writeFileSync(join(root, name), "contenido de prueba\n");
    expect(await registered.get("git_status")!.run({}, context)).toMatchObject({
      ok: true, output: { branch: "main", untracked: [name] },
    });
    expect(await registered.get("git_add")!.run({ filePath: name }, context)).toMatchObject({ ok: true });
    expect(await registered.get("git_status")!.run({}, context)).toMatchObject({ ok: true, output: { added: [name] } });
    expect(await registered.get("git_diff")!.run({ staged: true, filePath: name }, context)).toMatchObject({
      ok: true, output: { stdout: expect.stringContaining("+contenido de prueba") },
    });
    expect(await registered.get("git_commit")!.run({ message: "Prueba de Git" }, context)).toMatchObject({ ok: true });
    expect(await registered.get("git_log")!.run({ limit: 1 }, context)).toMatchObject({
      ok: true, output: { stdout: expect.stringContaining("Prueba de Git") },
    });
    expect(() => registered.get("git_fetch")!.run({ remote: "--all" }, context)).toThrow("Referencia Git");
    await expect(registered.get("git_add")!.run({ filePath: "../fuera" }, context)).rejects.toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);
