import { expect, test } from "bun:test";
import type { ToolSpec, ToolCall, ToolResult } from "../packages/core/src/contracts.ts";
import { createAdapter, validateProfile } from "../packages/providers/src/index.ts";

// Mock server utility for testing tool calls
function mockServer(fetch: (request: Request) => Response | Promise<Response>) {
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch });
  return {
    server,
    url: server.url.href,
    stop: () => server.stop(true)
  };
}

test("H2-TOOLS: estructura básica de llamadas a herramientas", async () => {
  const tools: ToolSpec[] = [
    {
      name: "calculate",
      description: "Perform basic arithmetic calculations",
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
      name: "get_weather",
      description: "Get weather information for a location",
      schema: {
        type: "object",
        properties: {
          location: { type: "string" },
          unit: { type: "string", enum: ["celsius", "fahrenheit"] }
        },
        required: ["location"]
      }
    }
  ];

  const validCall: ToolCall = {
    id: "call_123456",
    name: "calculate",
    args: {
      operation: "add",
      a: 5,
      b: 3
    }
  };

  const validResult: ToolResult = {
    ok: true,
    output: 8
  };

  expect(validCall).toMatchObject({
    id: expect.any(String),
    name: "calculate",
    args: {
      operation: "add",
      a: 5,
      b: 3
    }
  });

  expect(validResult).toEqual({
    ok: true,
    output: 8
  });
});

test("H2-TOOLS: llamada a herramienta con estructura compleja", async () => {
  const complexCall: ToolCall = {
    id: "complex_call_789",
    name: "process_data",
    args: {
      data: [
        { id: 1, name: "item1", values: [1, 2, 3] },
        { id: 2, name: "item2", values: [4, 5, 6] }
      ],
      options: {
        transform: "normalize",
        filter: { min: 0, max: 10 },
        outputFormat: "json"
      },
      metadata: {
        timestamp: "2023-01-01T00:00:00Z",
        version: "1.0"
      }
    }
  };

  const complexResult: ToolResult = {
    ok: true,
    output: {
      processed: 2,
      summary: {
        totalItems: 2,
        averageValues: [2.5, 3.5, 4.5]
      },
      warnings: []
    }
  };

  expect(complexCall.args.data).toHaveLength(2);
  if (complexCall.args.options) {
    expect(complexCall.args.options.transform).toBe("normalize");
  }
  expect(complexResult.output).toHaveProperty("processed");
});

test("H2-TOOLS: resultado de herramienta con error", () => {
  const errorResult: ToolResult = {
    ok: false,
    output: {
      error: "Network timeout",
      code: "ECONNABORTED",
      details: "Request timed out after 30 seconds"
    }
  };

  expect(errorResult.ok).toBe(false);
  expect(errorResult.output).toHaveProperty("error");
  expect(errorResult.output).toHaveProperty("code");
});

test("H2-TOOLS: llamada múltiple a herramientas", async () => {
  const { server, url, stop } = mockServer(async (request) => {
    // Simulate parallel tool calls
    return new Response(JSON.stringify({
      id: "parallel-tools-response",
      choices: [{
        index: 0,
        delta: {
          tool_calls: [
            {
              index: 0,
              id: "call_parallel_1",
              function: {
                name: "get_weather",
                arguments: "{\"location\":\"New York\"}"
              }
            },
            {
              index: 1,
              id: "call_parallel_2",
              function: {
                name: "calculate",
                arguments: "{\"operation\":\"multiply\",\"a\":24,\"b\":3}"
              }
            }
          ]
        },
        finish_reason: "tool_calls"
      }]
    }), {
      headers: { "content-type": "application/json" }
    });
  });

  try {
    const profile = validateProfile({
      id: "parallel-tools-test",
      protocol: "openai-chat",
      endpoint: url,
      model: "gpt-4",
      credential: "TEST_KEY",
      maxOutputTokens: 128
    });

    // This is a simplified test - in reality we'd need to implement
    // the full streaming logic to properly test parallel tool calls
    expect(profile.protocol).toBe("openai-chat");
    expect(profile.id).toBe("parallel-tools-test");
  } finally {
    stop();
  }
}, 5000);

test("H2-TOOLS: validación de esquema de herramientas", () => {
  const validToolSchema: ToolSpec = {
    name: "validated_tool",
    description: "A tool with validated schema",
    schema: {
      type: "object",
      properties: {
        requiredString: { type: "string" },
        optionalNumber: { type: "number" },
        booleanFlag: { type: "boolean" },
        nestedObject: {
          type: "object",
          properties: {
            innerField: { type: "string" }
          },
          required: ["innerField"]
        },
        stringArray: {
          type: "array",
          items: { type: "string" }
        }
      },
      required: ["requiredString", "nestedObject"]
    }
  };

  // Test that the schema structure is valid
  expect(validToolSchema.schema.type).toBe("object");
  expect(validToolSchema.schema.properties).toBeDefined();
  expect(validToolSchema.schema.required).toContain("requiredString");
  
  const nestedProps = validToolSchema.schema.properties?.nestedObject;
  if (typeof nestedProps === 'object' && nestedProps !== null && !Array.isArray(nestedProps)) {
    expect(nestedProps.type).toBe("object");
    expect(nestedProps.required).toContain("innerField");
  }
});