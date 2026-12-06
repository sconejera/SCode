import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderProfile, CapabilityEvidence } from "../packages/providers/src/profile";
import { createAdapter, evidence, hasCapability, listModels, probeTools, routeModel, validateProfile } from "../packages/providers/src/index";
import { openState } from "../packages/storage/src/workspaces";
import type { ToolSpec } from "../packages/core/src/contracts";

const temporary: string[] = [];

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-h2-acceptance-"));
  temporary.push(path);
  return path;
}

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

test("H2-ACCEPTANCE: flujo completo de gestión de perfiles y capacidades", async () => {
  const directory = temp();
  const store = openState(directory);
  
  try {
    // 1. Create workspace
    const root = join(directory, "acceptance-test-project");
    require("node:fs").mkdirSync(root, { recursive: true });
    const workspace = store.register(root);
    expect(workspace).toBeDefined();
    
    // 2. Create multiple profiles with different configurations
    const profiles: ProviderProfile[] = [
      // Profile with API key credential
      validateProfile({
        id: "openai-production",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-4-turbo",
        credential: "OPENAI_PROD_KEY",
        maxOutputTokens: 4096,
        contextTokens: 128000,
        inputUsdPerMillion: 10.0,
        outputUsdPerMillion: 30.0,
        capabilities: {
          tools: evidence(
            { id: "openai-production", protocol: "openai-chat", endpoint: "https://api.openai.com/v1", model: "gpt-4-turbo", credential: "OPENAI_PROD_KEY", maxOutputTokens: 4096 },
            "observed",
            "Performance testing Oct 2026"
          ),
          streaming: evidence(
            { id: "openai-production", protocol: "openai-chat", endpoint: "https://api.openai.com/v1", model: "gpt-4-turbo", credential: "OPENAI_PROD_KEY", maxOutputTokens: 4096 },
            "declared",
            "OpenAI documentation"
          )
        }
      }),
      
      // Profile with SigV4 authentication
      validateProfile({
        id: "bedrock-claude",
        protocol: "anthropic",
        endpoint: "https://bedrock-runtime.us-west-2.amazonaws.com",
        model: "anthropic.claude-3-sonnet-20240229-v1:0",
        authentication: {
          type: "sigv4",
          profile: "production",
          region: "us-west-2",
          service: "bedrock-runtime"
        },
        maxOutputTokens: 4096,
        contextTokens: 200000,
        capabilities: {
          tools: evidence(
            { id: "bedrock-claude", protocol: "anthropic", endpoint: "https://bedrock-runtime.us-west-2.amazonaws.com", model: "anthropic.claude-3-sonnet-20240229-v1:0", maxOutputTokens: 4096 },
            "observed",
            "Integration test Nov 2026"
          )
        }
      }),
      
      // Local development profile
      validateProfile({
        id: "ollama-local",
        protocol: "ollama",
        endpoint: "http://127.0.0.1:11434",
        model: "llama3.1:8b",
        maxOutputTokens: 2048,
        chatTokenLimit: "max_tokens"
      })
    ];
    
    // 3. Validate all profiles were created correctly
    expect(profiles).toHaveLength(3);
    expect(profiles[0].id).toBe("openai-production");
    expect(profiles[1].id).toBe("bedrock-claude");
    expect(profiles[2].id).toBe("ollama-local");
    
    // 4. Test capability checking
    expect(hasCapability(profiles[0], "tools")).toBe(true);
    expect(hasCapability(profiles[0], "streaming")).toBe(true);
    expect(hasCapability(profiles[1], "tools")).toBe(true);
    expect(hasCapability(profiles[2], "tools")).toBe(false); // No capability evidence
    
    // 5. Test model routing with various constraints
    const routingTests = [
      // Route requiring tools capability
      {
        requirements: {
          allowedIds: profiles.map(p => p.id),
          capabilities: ["tools"] as const
        },
        expected: "openai-production" // First matching by cost (null in this case)
      },
      
      // Route with budget constraint
      {
        requirements: {
          allowedIds: profiles.map(p => p.id),
          capabilities: ["tools"] as const,
          budgetUsd: 0.05, // 5 cents
          inputTokens: 1000,
          outputTokens: 500
        },
        expected: "openai-production"
      },
      
      // Route preferring specific profile
      {
        requirements: {
          allowedIds: profiles.map(p => p.id),
          preferred: "bedrock-claude",
          capabilities: ["tools"] as const
        },
        expected: "bedrock-claude"
      },
      
      // Route for local only
      {
        requirements: {
          allowedIds: profiles.map(p => p.id),
          localOnly: true
        },
        expected: "ollama-local"
      }
    ];
    
    for (const testCase of routingTests) {
      const result = routeModel(profiles, testCase.requirements);
      expect(result.profile.id).toBe(testCase.expected);
    }
    
    // 6. Test fingerprint consistency
    const fingerprint1 = JSON.stringify([
      profiles[0].id, profiles[0].protocol, profiles[0].endpoint, profiles[0].model,
      profiles[0].credential ?? null, profiles[0].credentialRevision ?? null,
      profiles[0].chatTokenLimit ?? null, profiles[0].chatUsage ?? null
    ]);
    
    const profileCopy = validateProfile({...profiles[0]});
    const fingerprint2 = JSON.stringify([
      profileCopy.id, profileCopy.protocol, profileCopy.endpoint, profileCopy.model,
      profileCopy.credential ?? null, profileCopy.credentialRevision ?? null,
      profileCopy.chatTokenLimit ?? null, profileCopy.chatUsage ?? null
    ]);
    
    expect(fingerprint1).toBe(fingerprint2);
    
  } finally {
    store.close();
  }
}, 10000);

test("H2-ACCEPTANCE: integración completa de llamadas a herramientas", async () => {
  // Setup mock server to simulate tool calling flow
  const server = Bun.serve({ 
    hostname: "127.0.0.1", 
    port: 0, 
    fetch: async (request) => {
      const body = (await request.json()) as Record<string, any>;
      
      // Tool calling sequence simulation
      if (body.messages?.length === 1 && body.messages[0].role === "user") {
        // First response: model requests tool calls
        return new Response(JSON.stringify({
          id: "response-1",
          choices: [{
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: "call_math_1",
                  function: {
                    name: "calculate",
                    arguments: "{\"operation\":\"add\",\"a\":15,\"b\":27}"
                  }
                },
                {
                  index: 1,
                  id: "call_weather_1",
                  function: {
                    name: "get_current_weather",
                    arguments: "{\"location\":\"Seattle, WA\"}"
                  }
                }
              ]
            },
            finish_reason: "tool_calls"
          }]
        }), {
          headers: { "content-type": "application/json" }
        });
      }
      
      // Second response: model processes tool results
      return new Response(JSON.stringify({
        id: "response-2",
        choices: [{
          index: 0,
          delta: {
            content: "Based on the calculations, 15 + 27 equals 42. The current weather in Seattle is sunny with a temperature of 72°F."
          },
          finish_reason: "stop"
        }]
      }), {
        headers: { "content-type": "application/json" }
      });
    }
  });
  
  try {
    // Create profile for testing
    const profile = validateProfile({
      id: "tool-integration-test",
      protocol: "openai-chat",
      endpoint: server.url.href,
      model: "gpt-4",
      credential: "TEST_INTEGRATION_KEY",
      maxOutputTokens: 512
    });
    
    // Define tools
    const tools: ToolSpec[] = [
      {
        name: "calculate",
        description: "Perform mathematical calculations",
        schema: {
          type: "object",
          properties: {
            operation: { type: "string", enum: ["add", "subtract", "multiply", "divide"] },
            a: { type: "number" },
            b: { type: "number" }
          },
          required: ["operation", "a", "b"]
        }
      },
      {
        name: "get_current_weather",
        description: "Get current weather for a location",
        schema: {
          type: "object",
          properties: {
            location: { type: "string" }
          },
          required: ["location"]
        }
      }
    ];
    
    // Create adapter and test streaming
    const adapter = createAdapter(profile);
    const messages = [{ role: "user" as const, text: "What is 15 + 27 and what's the weather in Seattle?" }];
    const signal = new AbortController().signal;
    
    // Collect first round events (tool calls)
    const firstRoundEvents = [];
    for await (const event of adapter.stream(messages, tools, signal)) {
      firstRoundEvents.push(event);
    }
    
    // Verify tool calls were received
    const toolCallEvents = firstRoundEvents.filter(e => e.type === "call");
    expect(toolCallEvents).toHaveLength(2);
    
    const calculateCall = toolCallEvents.find(e => e.call.name === "calculate")?.call;
    const weatherCall = toolCallEvents.find(e => e.call.name === "get_current_weather")?.call;
    
    expect(calculateCall).toBeDefined();
    expect(weatherCall).toBeDefined();
    
    if (calculateCall) {
      expect(calculateCall.args).toEqual({ operation: "add", a: 15, b: 27 });
    }
    
    if (weatherCall) {
      expect(weatherCall.args.location).toBe("Seattle, WA");
    }
    
    // Verify end event indicates tool_calls reason
    const firstEndEvent = firstRoundEvents.find(e => e.type === "end");
    expect(firstEndEvent?.type).toBe("end");
    expect(firstEndEvent?.reason).toBe("tools");
    
  } finally {
    server.stop(true);
  }
}, 10000);

test("H2-ACCEPTANCE: manejo de errores en todo el stack", async () => {
  // Test various error scenarios
  const errorServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => new Response("", { status: 429, headers: { "retry-after": "5" } })
  });
  
  try {
    const profile = validateProfile({
      id: "error-handling-test",
      protocol: "openai-chat",
      endpoint: errorServer.url.href,
      model: "gpt-4",
      credential: "RATE_LIMITED_KEY",
      maxOutputTokens: 128
    });
    
    // Test rate limiting error handling
    await expect(listModels(profile, undefined, new AbortController().signal))
      .rejects.toMatchObject({ 
        kind: "rate", 
        status: 429, 
        retryAfter: "5" 
      });
    
    // Test validation errors
    expect(() => validateProfile({
      id: "invalid-test",
      protocol: "nonexistent-protocol", // Invalid protocol
      endpoint: "https://api.example.com/v1",
      model: "test-model",
      maxOutputTokens: 128
    })).toThrow("Protocolo de modelo no implementado");
    
    // Test capability evidence with invalid data
    expect(() => validateProfile({
      id: "invalid-capability-test",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4",
      credential: "OPENAI_API_KEY",
      maxOutputTokens: 128,
      capabilities: {
        tools: {
          status: "invalid-status", // Invalid status
          source: "test",
          checkedAt: new Date().toISOString(),
          fingerprint: "test-fingerprint"
        }
      }
    })).toThrow("Evidencia inválida para tools");
    
  } finally {
    errorServer.stop(true);
  }
}, 5000);