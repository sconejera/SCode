import { expect, test } from "bun:test";
import { bedrockConnection } from "../apps/cli/src/connect.ts";

function responses(values: string[]) {
  let i = 0;
  const hidden: boolean[] = [];
  return { hidden, ask: async (_label: string, mask = false) => {
    hidden.push(mask);
    const value = values[i++];
    if (value === undefined) throw new Error("Missing fixture answer");
    return value;
  } };
}

test("Bedrock SSO selects the explicit profile, region and model without storing keys", async () => {
  const fixture = responses(["1", "fixture-sso", "us-east-2", "1", "1", "qwen.fixture", "1024", "work", "s"]);
  const result = await bedrockConnection(fixture.ask, []);
  expect(result.loginProfile).toBe("work");
  expect(result.profile.authentication).toEqual({ type: "sigv4", profile: "work", region: "us-east-2", service: "bedrock" });
  expect(result.profile.endpoint).toBe("https://bedrock-runtime.us-east-2.amazonaws.com/openai/v1");
  expect(result.profile.credential).toBeUndefined();
  expect(result.secret).toBeUndefined();
});

test("Bedrock API Key is hidden and absent from the persisted profile", async () => {
  const fixture = responses(["2", "fixture-api", "us-east-1", "2", "1", "1", "fixture-model", "256", "", "fixture-key"]);
  const result = await bedrockConnection(fixture.ask, []);
  expect(result.profile.endpoint).toBe("https://bedrock-mantle.us-east-1.api.aws/v1");
  expect(result.profile.authentication).toBeUndefined();
  expect(result.secret).toBe("fixture-key");
  expect(JSON.stringify(result.profile)).not.toContain("fixture-key");
  expect(fixture.hidden.at(-1)).toBeTrue();
});

test("The connection wizard does not overwrite an existing profile", async () => {
  const fixture = responses(["1", "existing"]);
  await expect(bedrockConnection(fixture.ask, ["existing"])).rejects.toThrow("identificador nuevo");
});
