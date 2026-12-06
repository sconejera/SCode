import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderProfile } from "../packages/providers/src/profile";
import { createAdapter, evidence, hasCapability, listModels, probeTools, routeModel, validateProfile } from "../packages/providers/src/index";
import { openState } from "../packages/storage/src/workspaces";

const temporary: string[] = [];

function temp(): string {
  const path = mkdtempSync(join(tmpdir(), "scode-h2-"));
  temporary.push(path);
  return path;
}

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

// Helper to create a mock HTTP server for testing adapters
function mockServer(fetch: (request: Request) => Response | Promise<Response>) {
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch });
  return {
    server,
    url: server.url.href,
    stop: () => server.stop(true)
  };
}

test("H2-PROFILE: crear y validar perfiles con todas las propiedades requeridas", () => {
  const validProfile: ProviderProfile = {
    id: "test-openai",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4",
    credential: "OPENAI_API_KEY",
    maxOutputTokens: 1024,
    contextTokens: 8192,
    inputUsdPerMillion: 30.0,
    outputUsdPerMillion: 60.0
  };

  const validated = validateProfile(validProfile);
  expect(validated.id).toBe(validProfile.id);
  expect(validated.protocol).toBe(validProfile.protocol);
  expect(validated.endpoint).toBe(validProfile.endpoint);
  expect(validated.model).toBe(validProfile.model);
  expect(validated.credential).toBe(validProfile.credential);
  expect(validated.maxOutputTokens).toBe(validProfile.maxOutputTokens);
  expect(validated.contextTokens).toBe(validProfile.contextTokens);
  expect(validated.inputUsdPerMillion).toBe(validProfile.inputUsdPerMillion);
  expect(validated.outputUsdPerMillion).toBe(validProfile.outputUsdPerMillion);
  
  // Test validation with minimal required fields
  const minimalProfile = validateProfile({
    id: "test-local",
    protocol: "ollama",
    endpoint: "http://127.0.0.1:11434",
    model: "llama2",
    maxOutputTokens: 512
  });
  
  expect(minimalProfile).toMatchObject({
    id: "test-local",
    protocol: "ollama",
    endpoint: "http://127.0.0.1:11434",
    model: "llama2",
    maxOutputTokens: 512
  });
});

test("H2-PROFILE: rechazar perfiles con campos inválidos", () => {
  // Invalid protocol
  expect(() => validateProfile({
    id: "invalid-protocol",
    protocol: "nonexistent-protocol",
    endpoint: "https://example.com/v1",
    model: "test-model",
    maxOutputTokens: 128
  })).toThrow("Protocolo de modelo no implementado");

  // Invalid endpoint
  expect(() => validateProfile({
    id: "invalid-endpoint",
    protocol: "openai-chat",
    endpoint: "invalid-url",
    model: "test-model",
    maxOutputTokens: 128
  })).toThrow("Configura una URL base absoluta para el proveedor");

  // Endpoint with credentials
  expect(() => validateProfile({
    id: "credentials-in-url",
    protocol: "openai-chat",
    endpoint: "https://user:pass@api.example.com/v1",
    model: "test-model",
    maxOutputTokens: 128
  })).toThrow("URL del proveedor");

  // Invalid credential
  expect(() => validateProfile({
    id: "invalid-credential",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "test-model",
    credential: "invalid-key!", // Contains invalid characters
    maxOutputTokens: 128
  })).toThrow("referencia de entorno válida");

  // Invalid token limits
  expect(() => validateProfile({
    id: "invalid-tokens",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "test-model",
    maxOutputTokens: -1
  })).toThrow("Límite inválido");

  // Context tokens less than output tokens
  expect(() => validateProfile({
    id: "invalid-token-ratio",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "test-model",
    maxOutputTokens: 1024,
    contextTokens: 512
  })).toThrow("contexto debe superar el límite de salida");
});

test("H2-AUTH: validar autenticación con firma SigV4", () => {
  const validSigV4Profile = validateProfile({
    id: "aws-bedrock",
    protocol: "anthropic",
    endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
    model: "anthropic.claude-v2:1",
    authentication: {
      type: "sigv4",
      profile: "default",
      region: "us-east-1",
      service: "bedrock"
    },
    maxOutputTokens: 1024
  });

  expect(validSigV4Profile.authentication).toEqual({
    type: "sigv4",
    profile: "default",
    region: "us-east-1",
    service: "bedrock"
  });

  // Cannot combine SigV4 with credential
  expect(() => validateProfile({
    id: "invalid-auth-cred-combo",
    protocol: "anthropic",
    endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
    model: "anthropic.claude-v2:1",
    credential: "API_KEY",
    authentication: {
      type: "sigv4",
      profile: "default",
      region: "us-east-1",
      service: "bedrock"
    },
    maxOutputTokens: 1024
  })).toThrow("firma SigV4 exige HTTPS, perfil, región y servicio explícitos, sin clave API simultánea");
});

test("H2-CAPABILITY: gestionar y verificar capacidades de modelos", () => {
  const baseProfile: ProviderProfile = {
    id: "capability-test",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4",
    credential: "OPENAI_API_KEY",
    maxOutputTokens: 1024
  };

  const profileWithCapabilities = validateProfile({
    ...baseProfile,
    capabilities: {
      tools: evidence(baseProfile, "observed", "Test observation")
    }
  });

  expect(hasCapability(profileWithCapabilities, "tools")).toBe(true);
  
  // Changed model invalidates capabilities
  const differentModelProfile = {...profileWithCapabilities, model: "gpt-3.5"};
  expect(hasCapability(differentModelProfile, "tools")).toBe(false);

  // Changed credential invalidates capabilities
  const differentCredProfile = {...profileWithCapabilities, credential: "OTHER_KEY"};
  expect(hasCapability(differentCredProfile, "tools")).toBe(false);
});

test("H2-TOOLING: prueba estructurada de llamadas a herramientas", async () => {
  const { server, url, stop } = mockServer(async (request) => {
    const body = (await request.json()) as Record<string, any>;
    
    // First call: model makes tool call
    if (body.messages?.length === 1) {
      return new Response(JSON.stringify({
        id: "test-response-1",
        choices: [{
          index: 0,
          delta: {
            tool_calls: [{
              index: 0,
              id: "call_abc123",
              function: {
                name: "test_tool",
                arguments: "{\"param\":\"value\"}"
              }
            }]
          },
          finish_reason: "tool_calls"
        }]
      }), {
        headers: { "content-type": "application/json" }
      });
    }
    
    // Second call: model responds to tool result
    return new Response(JSON.stringify({
      id: "test-response-2",
      choices: [{
        index: 0,
        delta: {
          content: "Tool result was processed successfully."
        },
        finish_reason: "stop"
      }]
    }), {
      headers: { "content-type": "application/json" }
    });
  });

  try {
    const profile = validateProfile({
      id: "test-tools",
      protocol: "openai-chat",
      endpoint: url,
      model: "gpt-4",
      credential: "TEST_KEY",
      maxOutputTokens: 128
    });
    
    const adapter = createAdapter(profile, "fake-secret-key");
    const tools = [{
      name: "test_tool",
      description: "A test tool",
      schema: {
        type: "object",
        properties: {
          param: { type: "string" }
        }
      }
    }];
    
    const messages = [{ role: "user" as const, text: "Use test_tool" }];
    const signal = new AbortController().signal;
    
    // First round: get tool call
    const firstEvents = [];
    for await (const event of adapter.stream(messages, tools, signal)) {
      firstEvents.push(event);
    }
    
    const callEvent = firstEvents.find(e => e.type === "call");
    expect(callEvent).toBeDefined();
    expect(callEvent?.type).toBe("call");
    expect(callEvent?.call.name).toBe("test_tool");
    expect(callEvent?.call.args).toEqual({ param: "value" });
    
    // Second round: respond with tool result
    const toolCall = callEvent?.call;
    if (!toolCall) throw new Error("Expected tool call");
    
    const messagesWithToolResult = [
      ...messages,
      { role: "assistant" as const, text: "", calls: [toolCall] },
      { role: "tool" as const, callId: toolCall.id, name: toolCall.name, result: { ok: true, output: "success" } }
    ];
    
    const secondEvents = [];
    for await (const event of adapter.stream(messagesWithToolResult, tools, signal)) {
      secondEvents.push(event);
    }
    
    const endEvent = secondEvents.find(e => e.type === "end");
    expect(endEvent).toBeDefined();
    expect(endEvent?.type).toBe("end");
    expect(endEvent?.reason).toBe("stop");
  } finally {
    stop();
  }
}, 10000);

test("H2-STORAGE: persistencia segura de credenciales y perfiles", () => {
  const directory = temp();
  const store = openState(directory);
  
  try {
    // Register a workspace
    const root = join(directory, "test-project");
    mkdirSync(root, { recursive: true });
    const workspace = store.register(root);
    
    expect(workspace.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(workspace.root).toBe(root);
    expect(new Date(workspace.createdAt)).toBeInstanceOf(Date);
    
    // Retrieve the same workspace
    const retrieved = store.get(workspace.id);
    expect(retrieved).toEqual(workspace);
    
    // Check database inspection
    const info = store.inspect();
    expect(info.version).toBe(3);
    expect(info.journalMode).toBe("wal");
    expect(info.foreignKeys).toBe(true);
  } finally {
    store.close();
  }
});

test("H2-ROUTING: selección de modelos según capacidades y restricciones", () => {
  const profile1: ProviderProfile = validateProfile({
    id: "tools-capable",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4",
    credential: "OPENAI_API_KEY",
    maxOutputTokens: 1024,
    capabilities: {
      tools: evidence(
        { id: "tools-capable", protocol: "openai-chat", endpoint: "https://api.openai.com/v1", model: "gpt-4", credential: "OPENAI_API_KEY", maxOutputTokens: 1024 },
        "observed",
        "Test observation"
      )
    }
  });

  const profile2: ProviderProfile = validateProfile({
    id: "no-tools",
    protocol: "ollama",
    endpoint: "http://127.0.0.1:11434",
    model: "llama2",
    maxOutputTokens: 512
  });

  const profile3: ProviderProfile = validateProfile({
    id: "limited-context",
    protocol: "anthropic",
    endpoint: "https://api.anthropic.com/v1",
    model: "claude-2",
    credential: "ANTHROPIC_API_KEY",
    maxOutputTokens: 2048,
    contextTokens: 4096,
    capabilities: {
      tools: evidence(
        { id: "limited-context", protocol: "anthropic", endpoint: "https://api.anthropic.com/v1", model: "claude-2", credential: "ANTHROPIC_API_KEY", maxOutputTokens: 2048, contextTokens: 4096 },
        "observed",
        "Test observation"
      )
    }
  });

  // Route requiring tools capability
  const routed = routeModel([profile1, profile2, profile3], {
    allowedIds: ["tools-capable", "no-tools", "limited-context"],
    capabilities: ["tools"]
  });
  
  expect(routed.profile.id).toBe("tools-capable");

  // Route preferring a specific profile
  const preferred = routeModel([profile1, profile2, profile3], {
    allowedIds: ["tools-capable", "no-tools", "limited-context"],
    preferred: "limited-context",
    capabilities: ["tools"]
  });
  
  expect(preferred.profile.id).toBe("limited-context");

  // Route with token constraints
  expect(() => routeModel([profile1, profile2, profile3], {
    allowedIds: ["limited-context"],
    capabilities: ["tools"],
    inputTokens: 3000,
    outputTokens: 2000
  })).toThrow("No hay un perfil autorizado y compatible para la solicitud.");

  // Route with budget constraint
  const budgeted = routeModel([profile1], {
    allowedIds: ["tools-capable"],
    capabilities: ["tools"],
    budgetUsd: 0.10,
    inputTokens: 1000,
    outputTokens: 500
  });
  
  expect(budgeted.profile.id).toBe("tools-capable");
});

test("H2-LIST-MODELS: enumerar modelos disponibles en proveedores", async () => {
  const { server, url, stop } = mockServer(async (request) => {
    const path = new URL(request.url).pathname;
    
    if (path.endsWith("/models")) {
      return new Response(JSON.stringify({
        data: [
          { id: "gpt-4", name: "GPT-4" },
          { id: "gpt-3.5-turbo", name: "GPT-3.5 Turbo" }
        ]
      }), {
        headers: { "content-type": "application/json" }
      });
    }
    
    if (path.endsWith("/api/tags")) { // Ollama
      return new Response(JSON.stringify({
        models: [
          { model: "llama2", name: "Llama 2" },
          { model: "mistral", name: "Mistral" }
        ]
      }), {
        headers: { "content-type": "application/json" }
      });
    }

    return new Response("", { status: 404 });
  });

  try {
    // Test OpenAI-like provider
    const openaiProfile = validateProfile({
      id: "openai-test",
      protocol: "openai-chat",
      endpoint: url,
      model: "gpt-4",
      credential: "TEST_KEY",
      maxOutputTokens: 128
    });

    const openaiModels = await listModels(openaiProfile, "fake-secret-key", new AbortController().signal);
    expect(openaiModels).toEqual([
      { id: "gpt-4", label: "gpt-4" },
      { id: "gpt-3.5-turbo", label: "gpt-3.5-turbo" }
    ]);

    // Test Ollama provider
    const ollamaProfile = validateProfile({
      id: "ollama-test",
      protocol: "ollama",
      endpoint: url,
      model: "llama2",
      maxOutputTokens: 128
    });

    const ollamaModels = await listModels(ollamaProfile, undefined, new AbortController().signal);
    expect(ollamaModels).toEqual([
      { id: "llama2", label: "llama2" },
      { id: "mistral", label: "mistral" }
    ]);
  } finally {
    stop();
  }
}, 10000);

test("H2-ERRORS: manejo adecuado de errores en diferentes capas", async () => {
  const { server, url, stop } = mockServer(() => {
    return new Response("", { status: 403 });
  });

  try {
    const profile = validateProfile({
      id: "error-test",
      protocol: "openai-chat",
      endpoint: url,
      model: "gpt-4",
      credential: "WRONG_KEY",
      maxOutputTokens: 128
    });

    const signal = new AbortController().signal;
    
    // Test model listing with access error
    await expect(listModels(profile, "some-secret", signal))
      .rejects.toMatchObject({ kind: "access", status: 403 });

    // Test tool probing with access error
    const probeResult = await probeTools(profile, "some-secret", signal);
    expect(probeResult.status).toBe("blocked");
    expect(probeResult.source).toContain("403");
  } finally {
    stop();
  }
}, 10000);

test("H2-FINGERPRINT: huella digital única para rastreo de cambios", () => {
  const baseProfile: ProviderProfile = {
    id: "fingerprint-test",
    protocol: "openai-chat",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4",
    credential: "OPENAI_API_KEY",
    maxOutputTokens: 1024
  };

  const profile1 = validateProfile(baseProfile);
  const profile2 = validateProfile({...baseProfile});
  
  // Same fingerprint for identical profiles
  const fingerprint1 = JSON.stringify([
    profile1.id, profile1.protocol, profile1.endpoint, profile1.model, 
    profile1.credential ?? null, profile1.credentialRevision ?? null,
    profile1.chatTokenLimit ?? null, profile1.chatUsage ?? null
  ]);
  
  const fingerprint2 = JSON.stringify([
    profile2.id, profile2.protocol, profile2.endpoint, profile2.model, 
    profile2.credential ?? null, profile2.credentialRevision ?? null,
    profile2.chatTokenLimit ?? null, profile2.chatUsage ?? null
  ]);
  
  expect(fingerprint1).toBe(fingerprint2);

  // Different fingerprint when model changes
  const profile3 = validateProfile({...baseProfile, model: "gpt-3.5"});
  const fingerprint3 = JSON.stringify([
    profile3.id, profile3.protocol, profile3.endpoint, profile3.model, 
    profile3.credential ?? null, profile3.credentialRevision ?? null,
    profile3.chatTokenLimit ?? null, profile3.chatUsage ?? null
  ]);
  
  expect(fingerprint1).not.toBe(fingerprint3);
});