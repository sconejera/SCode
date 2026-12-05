import { strict as assert } from "node:assert";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runPiped } from "../../packages/platform/src/process.ts";

const argument = process.argv[2];
if (!argument) throw new Error("Uso: bun tests/acceptance/h0-package.ts <ruta a scode>");

const binary = resolve(argument);
const sandbox = mkdtempSync(join(tmpdir(), "scode-package-"));
const project = join(sandbox, "proyecto á");
const state = join(sandbox, "datos del perfil");
mkdirSync(project);

async function run(...args: string[]) {
  const result = await runPiped({
    argv: [binary, ...args], cwd: project, env: { PATH: "" }, timeoutMs: 15000, maxOutputBytes: 8192,
  });
  assert.equal(result.stopReason, null, result.stderr);
  assert.equal(result.exitCode, 0, result.stderr || result.stdout);
  assert.equal(result.stderr, "");
  return result.stdout;
}

try {
  const version = (await run("--version")).trim();
  assert.match(version, /^\d+\.\d+\.\d+/);

  const first = JSON.parse(await run("workspace", "open", ".", "--data-dir", state, "--format", "json"));
  const reopened = JSON.parse(await run("workspace", "open", ".", "--data-dir", state, "--format", "ndjson"));
  assert.equal(first.schemaVersion, 1);
  assert.equal(first.type, "workspace.opened");
  assert.equal(typeof first.data.id, "string");
  assert.deepEqual(reopened, first);
  assert(await Bun.file(join(state, "state.sqlite")).exists());
  assert(!(await Bun.file(join(project, "state.sqlite")).exists()));

  const diagnosed = JSON.parse(await run("doctor", "--terminal", "--data-dir", state, "--format", "ndjson"));
  assert.equal(diagnosed.schemaVersion, 1);
  assert.equal(diagnosed.type, "doctor.result");
  assert.equal(diagnosed.data.scode, version);
  assert.equal(diagnosed.data.standalone, true);
  assert.equal(diagnosed.data.healthy, true);
  assert.equal(diagnosed.data.pty.markerSeen, true);
  assert.equal(diagnosed.data.pty.outputDrained, true);
  assert.equal(diagnosed.data.pty.exitCode, 0);
  console.log(JSON.stringify({ platform: diagnosed.data.platform, arch: diagnosed.data.arch, version, bun: diagnosed.data.bun, sqlite: diagnosed.data.sqlite, pty: diagnosed.data.pty }));
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
