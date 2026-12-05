import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ExperienceStore, HookRunner, SkillLibrary, connectMcp, expandSkillCommands, formatSkill, loadAttachment, routeAttachment } from "../packages/extensions/src/index.ts";

function fixture(run: (directory: string) => void | Promise<void>) {
  return async () => {
    const directory = mkdtempSync(join(tmpdir(), "scode-extensions-"));
    try { await run(directory); } finally { rmSync(directory, { recursive: true, force: true }); }
  };
}

function file(root: string, name: string, content: string | Uint8Array): string {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return path;
}

test("A-05: precedence, metadata, path triggers, legacy arguments and visibility", fixture((directory) => {
  const root = join(directory, "project");
  const home = join(directory, "home");
  const dataDir = join(directory, "data");
  const projectSkill = file(root, ".claude/skills/review/SKILL.md", formatSkill("review", "Review CSS", "Project review"));
  file(home, ".claude/skills/review/SKILL.md", "---\nname: review\ndescription: Personal review of CSS\narguments: [topic]\n---\nTopic: $topic / $0 / $ARGUMENTS[1].");
  file(root, ".claude/skills/local-style/SKILL.md", "---\nname: local-style\ndescription: Review CSS rules\npaths: [\"src/**/*.css\"]\n---\nCheck specificity.");
  file(root, ".claude/commands/report.md", "Report $ARGUMENTS.");
  file(root, ".claude/skills/manual/SKILL.md", "---\nname: manual\ndescription: Review CSS\ndisable-model-invocation: true\n---\nManual only.");
  const library = new SkillLibrary({ root, home, dataDir });
  expect(library.activate("review", '"keyboard focus" contrast').content.trim()).toBe("Topic: keyboard focus / keyboard focus / contrast.");
  expect(library.activate("report", "scope").content).toContain("Report scope.");
  expect(library.route("review CSS", ["src/styles/main.css"]).some(({ skill }) => skill.id === "local-style")).toBe(true);
  expect(library.route("review CSS", ["README.md"]).some(({ skill }) => ["local-style", "manual"].includes(skill.id))).toBe(false);
  library.disable("review");
  expect(() => new SkillLibrary({ root, home, dataDir }).activate("review")).toThrow("no admite");
  expect(readFileSync(projectSkill, "utf8")).toContain("Project review");
}));

test("A-05: preserve supporting files and require a host callback for command context", fixture(async (directory) => {
  const root = join(directory, "workspace");
  const incoming = join(directory, "incoming", "fixture");
  const dataDir = join(directory, "data");
  mkdirSync(root, { recursive: true });
  const content = "---\nname: fixture\ndescription: Review a verified result\n---\n!" + String.fromCharCode(96) + "echo context" + String.fromCharCode(96);
  file(incoming, "SKILL.md", content);
  file(incoming, "references/result.md", "data");
  const library = new SkillLibrary({ root, dataDir, home: join(directory, "home") });
  library.install(incoming);
  const rendered = library.activate("fixture");
  expect(rendered.dynamicContext).toBe(true);
  expect(await expandSkillCommands(rendered, async (command) => {
    expect(command).toBe("echo context");
    return "authorized output";
  })).toBe("authorized output");
  expect(() => library.resource("fixture", "../outside")).toThrow();
  const exported = join(directory, "exported");
  library.export("fixture", exported);
  expect(readFileSync(join(exported, "SKILL.md"), "utf8")).toBe(content);
  expect(readFileSync(join(exported, "references", "result.md"), "utf8")).toBe("data");
}));

test("A-06: experience deduplication, project scope, promotion and rollback", fixture((directory) => {
  const root = join(directory, "workspace");
  mkdirSync(root);
  const dataDir = join(directory, "data");
  const store = new ExperienceStore(dataDir);
  try {
    const draft = {
      title: "CSS focus", procedure: "Compare visible focus and normal state.", scope: root, verified: true, source: "session-1",
      evidence: [{ id: "test-1", kind: "test" as const, summary: "Focus indicator remains visible." }],
    };
    const first = store.record(draft);
    expect(store.record(draft).id).toBe(first.id);
    expect(() => store.promote(first.id)).toThrow("autorización");
    store.promote(first.id, { lowRiskAuto: true });
    store.feedback(first.id, true);
    expect(store.search("focus")).toEqual([]);
    expect(store.search("focus", root)[0]?.useful).toBe(1);
    const next = store.record({ ...draft, procedure: "Inspect visible focus, outline width, and contrast." });
    expect(next.version).toBe(2);
    expect(store.promote(next.id, { approved: true }).status).toBe("active");
    store.rollback(next.id, first.version, true);
    const library = new SkillLibrary({ root, dataDir, home: join(directory, "home") });
    expect(library.route("CSS focus").some(({ content }) => content.includes(draft.procedure))).toBe(true);
    expect(() => store.record({ ...draft, procedure: "api_key=never-store-this" })).toThrow("credencial");
  } finally {
    store.close();
  }
}));

test("A-07: file signature, size bounds, project scope and explicit provider transmission", fixture((directory) => {
  const root = join(directory, "workspace");
  const image = file(root, "image.txt", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const text = file(root, "report.md", "abcdef");
  const outside = file(directory, "private.txt", "private");
  const loaded = loadAttachment(image, { root });
  const profiles = [{ id: "chat", modalities: ["text"] }, { id: "vision", modalities: ["image"], mimeTypes: ["image/png"] }];
  expect(loaded.kind).toBe("image");
  expect(loaded.mime).toBe("image/png");
  expect(loaded.sha256).toHaveLength(64);
  expect(routeAttachment(loaded, profiles, { primary: "chat" }).type).toBe("blocked");
  const authorized = routeAttachment(loaded, profiles, { primary: "chat", authorize: (profile) => profile.id === "vision" });
  expect(authorized.type === "provider" && authorized.profile.id).toBe("vision");
  const extracted = loadAttachment(text, { root, maxText: 3 });
  expect(extracted.text).toBe("abc");
  expect(extracted.references[0]?.coverage).toBe("partial");
  expect(routeAttachment(extracted, profiles, { primary: "chat" }).type).toBe("blocked");
  expect(routeAttachment(extracted, profiles, { primary: "chat", authorize: () => true }).type).toBe("local");
  expect(() => loadAttachment(outside, { root })).toThrow("fuera");
  expect(() => loadAttachment(image, { root, maxBytes: 1 })).toThrow("tamaño");
}));

function zip(name: string, text: string): Buffer {
  const entry = Buffer.from(name);
  const body = Buffer.from(text);
  const crc = Bun.hash.crc32(body);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(body.length, 22);
  local.writeUInt16LE(entry.length, 26);
  const record = Buffer.alloc(46);
  record.writeUInt32LE(0x02014b50, 0);
  record.writeUInt32LE(crc, 16);
  record.writeUInt32LE(body.length, 20);
  record.writeUInt32LE(body.length, 24);
  record.writeUInt16LE(entry.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(record.length + entry.length, 12);
  end.writeUInt32LE(local.length + entry.length + body.length, 16);
  return Buffer.concat([local, entry, body, record, entry, end]);
}

test("A-07: extract regular ZIP entries in memory and reject traversal", fixture((directory) => {
  const accepted = file(directory, "data.blob", zip("docs/report.txt", "Review fixture"));
  const traversal = file(directory, "unsafe.blob", zip("../report.txt", "outside"));
  const loaded = loadAttachment(accepted, { root: directory });
  expect(loaded.mime).toBe("application/zip");
  expect(loaded.text).toContain("Review fixture");
  expect(loaded.references).toEqual([{ source: "docs/report.txt", coverage: "full" }]);
  expect(() => loadAttachment(traversal, { root: directory })).toThrow("no seguro");
}));

test("MCP: authorize, initialize, discover SSE, correlate results, and close the session", fixture(async (directory) => {
  const methods: string[] = [];
  const server = Bun.serve({
    port: 0, hostname: "127.0.0.1",
    async fetch(request) {
      if (request.method === "DELETE") {
        methods.push("close");
        expect(request.headers.get("mcp-session-id")).toBe("fixture-session");
        return new Response(null, { status: 204 });
      }
      const payload = await request.json() as { id?: number; method: string; params: { name?: string; arguments?: { name: string } } };
      methods.push(payload.method);
      const reply = (result: unknown) => JSON.stringify({ jsonrpc: "2.0", id: payload.id, result });
      if (payload.method === "initialize") return new Response(reply({ protocolVersion: "2025-11-25", capabilities: { tools: {} } }), { headers: { "mcp-session-id": "fixture-session" } });
      expect(request.headers.get("mcp-protocol-version")).toBe("2025-11-25");
      expect(request.headers.get("mcp-session-id")).toBe("fixture-session");
      if (payload.method === "notifications/initialized") return new Response(null, { status: 202 });
      if (payload.method === "tools/list") return new Response("data: " + reply({
        tools: [{ name: "greet", description: "Greet", inputSchema: { type: "object", properties: { name: { type: "string" } } } }],
      }) + "\n\n", { headers: { "content-type": "text/event-stream" } });
      if (payload.method === "tools/call") {
        expect(payload.params.name).toBe("greet");
        return new Response(reply({ content: [{ type: "text", text: "Hello " + payload.params.arguments?.name }] }));
      }
      return new Response(null, { status: 404 });
    },
  });
  const config = { name: "fixture", transport: "http" as const, url: new URL("/mcp", server.url).href };
  try {
    await expect(connectMcp(config, { authorized: false, root: directory })).rejects.toThrow("autorización");
    const client = await connectMcp(config, { authorized: true, root: directory });
    try {
      const [tool] = await client.tools();
      expect(tool?.name).toBe("mcp__fixture__greet");
      expect(tool?.effect).toBe("network");
      const result = await tool!.run({ name: "Ari" }, { root: directory, sessionId: "session", checkpoint() {}, signal: new AbortController().signal });
      expect(result).toEqual({ ok: true, output: { content: [{ type: "text", text: "Hello Ari" }] } });
    } finally {
      await client.close();
    }
    expect(methods).toEqual(["initialize", "notifications/initialized", "tools/list", "tools/call", "close"]);
  } finally {
    server.stop(true);
  }
}));

test("Hooks: explicit approval, command argv, masking, block and once semantics", fixture(async (directory) => {
  const fixturePath = file(directory, "command.ts", [
    "const data = JSON.parse(await Bun.stdin.text());",
    "if (data.api_key !== '[redacted]') process.exit(12);",
    "console.log(JSON.stringify({ decision: 'block', reason: 'Approval fixture' }));",
  ].join("\n"));
  const argv: [string, string, string] = [process.execPath, "--no-env-file", fixturePath];
  const configs = [{ id: "policy", event: "PreToolUse", transport: "command" as const, matcher: "run_*", argv, once: true }];
  expect(() => new HookRunner(configs, { approved: false, root: directory })).toThrow("aprobación");
  const runner = new HookRunner(configs, { approved: true, root: directory });
  expect((await runner.run("PreToolUse", { tool_name: "read_file", api_key: "sensitive value" })).denied).toBe(false);
  const verdict = await runner.run("PreToolUse", { tool_name: "run_command", api_key: "sensitive value" });
  expect(verdict.denied).toBe(true);
  expect(verdict.reason).toBe("Approval fixture");
  expect((await runner.run("PreToolUse", { tool_name: "run_command" })).denied).toBe(false);
}));
