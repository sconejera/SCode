import { expect, test } from "bun:test";
import { checkPublisher, collectCheck } from "./run.ts";

async function* sequence(...events: unknown[]) {
  for (const event of events) yield JSON.stringify(event);
}

const root = { schemaVersion: 1, sessionId: "parent", turnId: "work" };
const child = { schemaVersion: 1, sessionId: "child", turnId: "subtask" };

test("CI check uses the parent goal rather than the first successful subtask", async () => {
  const result = await collectCheck(sequence({ ...root, type: "turn.queued" }, { ...child, type: "turn.queued" },
    { ...child, type: "turn.finished", payload: { status: "achieved" } }, { ...root, type: "tool.finished" },
    { ...root, type: "turn.finished", payload: { status: "unverified", summary: "Private output" } }), Promise.resolve(3));
  expect(result).toEqual({ schemaVersion: 1, status: "unverified", sessionId: "parent", turnId: "work", exitCode: 3, toolsFinished: 1 });
});

test("CI check rejects success when no durable result agrees with code zero", async () => {
  expect((await collectCheck(sequence({ ...root, type: "turn.queued" }), Promise.resolve(0))).status).toBe("error");
  expect((await collectCheck(sequence({ ...root, type: "turn.queued" }, { ...root, type: "turn.finished", payload: { status: "achieved" } }), Promise.resolve(3))).status).toBe("error");
});

test("Publication is opt-in and builds a scoped commit check without transcript data", async () => {
  expect(checkPublisher({})).toBeUndefined();
  const sha = "a".repeat(40);
  const publish = checkPublisher({ SCODE_CI_PUBLISH: "github-check", SCODE_CI_PUBLISH_TOKEN: "fixture", GITHUB_REPOSITORY: "owner/repo", GITHUB_SHA: sha });
  expect(publish).toBeDefined();
  await publish?.({ schemaVersion: 1, status: "achieved", sessionId: "private-id", turnId: "work", exitCode: 0, toolsFinished: 1 }, async (url, init) => {
    expect(url).toBe("https://api.github.com/repos/owner/repo/check-runs");
    expect(init.redirect).toBe("error");
    expect(init.body).not.toContain("private-id");
    expect(JSON.parse(String(init.body))).toMatchObject({ head_sha: sha, conclusion: "success" });
    return new Response(null, { status: 201 });
  });
});
