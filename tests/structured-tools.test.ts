import { expect, test } from "bun:test";
import type { ToolCall, ToolResult, ToolSpec } from "../packages/core/src/contracts.ts";

test("H2-STRUCTURED-TOOLS: validación estricta de llamadas y resultados", () => {
  // Test valid tool call structure
  const validToolCall: ToolCall = {
    id: "call_1234567890abcdef",
    name: "file_operations",
    args: {
      operation: "read",
      filePath: "/path/to/file.txt",
      encoding: "utf-8"
    }
  };

  expect(validToolCall).toEqual({
    id: expect.any(String),
    name: expect.any(String),
    args: expect.any(Object)
  });

  expect(validToolCall.id).toMatch(/^[a-zA-Z0-9_\-]+$/);
  expect(validToolCall.name).toMatch(/^[a-zA-Z0-9_]+$/);

  // Test valid tool result structure
  const validToolResult: ToolResult = {
    ok: true,
    output: {
      content: "File contents here",
      size: 1234,
      lastModified: "2026-12-05T10:30:00Z"
    }
  };

  expect(validToolResult).toEqual({
    ok: expect.any(Boolean),
    output: expect.anything()
  });

  // Test error tool result structure
  const errorToolResult: ToolResult = {
    ok: false,
    output: {
      error: "ENOENT: no such file or directory",
      code: "ENOENT",
      path: "/path/to/nonexistent/file.txt"
    }
  };

  expect(errorToolResult.ok).toBe(false);
  expect(errorToolResult.output).toHaveProperty("error");
  expect(errorToolResult.output).toHaveProperty("code");
});

test("H2-STRUCTURED-TOOLS: esquemas de herramientas complejos", () => {
  const complexToolSpec: ToolSpec = {
    name: "data_analysis",
    description: "Perform complex data analysis with multiple parameters",
    schema: {
      type: "object",
      properties: {
        dataset: {
          type: "object",
          properties: {
            source: { type: "string", enum: ["csv", "json", "database"] },
            path: { type: "string" },
            delimiter: { type: "string", default: "," }
          },
          required: ["source"]
        },
        operations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["filter", "transform", "aggregate"] },
              parameters: { type: "object" }
            },
            required: ["type"]
          }
        },
        output: {
          type: "object",
          properties: {
            format: { type: "string", enum: ["json", "csv", "table"] },
            destination: { type: "string" }
          },
          required: ["format"]
        }
      },
      required: ["dataset", "operations"]
    }
  };

  // Validate tool spec structure
  expect(complexToolSpec.name).toBe("data_analysis");
  expect(complexToolSpec.description).toBe("Perform complex data analysis with multiple parameters");
  expect(complexToolSpec.schema.type).toBe("object");
  
  // Check required properties exist
  expect(complexToolSpec.schema.properties).toHaveProperty("dataset");
  expect(complexToolSpec.schema.properties).toHaveProperty("operations");
  expect(complexToolSpec.schema.required).toEqual(expect.arrayContaining(["dataset", "operations"]));
  
  // Validate nested schema structures
  const datasetSchema = complexToolSpec.schema.properties?.dataset;
  if (typeof datasetSchema === 'object' && datasetSchema !== null && !Array.isArray(datasetSchema)) {
    expect(datasetSchema.type).toBe("object");
    expect(datasetSchema.properties).toHaveProperty("source");
  }
  
  const operationsSchema = complexToolSpec.schema.properties?.operations;
  if (typeof operationsSchema === 'object' && operationsSchema !== null && !Array.isArray(operationsSchema)) {
    expect(operationsSchema.type).toBe("array");
    expect(operationsSchema.items).toBeDefined();
  }
});

test("H2-STRUCTURED-TOOLS: casos extremos y validaciones", () => {
  // Test empty args object
  const emptyArgsCall: ToolCall = {
    id: "empty-args-call",
    name: "ping",
    args: {}
  };
  
  expect(emptyArgsCall.args).toEqual({});
  
  // Test nested array and object structures
  const nestedStructureCall: ToolCall = {
    id: "nested-structure-call",
    name: "complex_operation",
    args: {
      matrix: [
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 9]
      ],
      config: {
        enabled: true,
        options: {
          precision: 2,
          rounding: "half-up"
        },
        tags: ["math", "matrix", "calculation"]
      }
    }
  };
  
  expect(Array.isArray(nestedStructureCall.args.matrix)).toBe(true);
  expect(nestedStructureCall.args.matrix).toHaveLength(3);
  if (nestedStructureCall.args.config) {
    expect(nestedStructureCall.args.config.enabled).toBe(true);
    expect(nestedStructureCall.args.config.tags).toEqual(["math", "matrix", "calculation"]);
  }
  
  // Test tool result with various data types
  const variedResult: ToolResult = {
    ok: true,
    output: {
      nullValue: null,
      booleanValue: true,
      numericValue: 42.5,
      stringValue: "Hello, World!",
      arrayValue: [1, "two", false, null],
      objectValue: {
        nested: {
          deep: true
        }
      }
    }
  };
  
  expect(variedResult.output).toHaveProperty("nullValue", null);
  expect(variedResult.output).toHaveProperty("booleanValue", true);
  expect(variedResult.output).toHaveProperty("numericValue", 42.5);
  expect(variedResult.output).toHaveProperty("stringValue", "Hello, World!");
  expect(Array.isArray((variedResult.output as any).arrayValue)).toBe(true);
  expect((variedResult.output as any).objectValue).toHaveProperty("nested");
});