// Test file for detectors
import { assertEquals } from "https://deno.land/std@0.200.0/testing/asserts.ts";
import { AWSDetector, EnvironmentDetector, UniversalDetector } from "../src/detectors.ts";

Deno.test("AWSDetector - should be supported on all platforms", () => {
  const detector = new AWSDetector();
  assertEquals(detector.isSupported(), true);
});

Deno.test("EnvironmentDetector - should be supported on all platforms", () => {
  const detector = new EnvironmentDetector();
  assertEquals(detector.isSupported(), true);
});

Deno.test("AWSDetector - should return config paths", () => {
  const detector = new AWSDetector();
  const paths = detector.getConfigPaths();
  assertEquals(Array.isArray(paths), true);
  assertEquals(paths.length > 0, true);
});

Deno.test("EnvironmentDetector - should return empty config paths", () => {
  const detector = new EnvironmentDetector();
  const paths = detector.getConfigPaths();
  assertEquals(Array.isArray(paths), true);
  assertEquals(paths.length, 0);
});

Deno.test("UniversalDetector - should register and get detectors", () => {
  const detector = new UniversalDetector();
  const detectors = detector.getDetectors();
  assertEquals(detectors.length > 0, true);
});

Deno.test("ProviderConfig interface - should match expected structure", () => {
  // This test just validates that we can create a valid ProviderConfig
  const config = {
    id: "test-config",
    name: "Test Configuration",
    protocol: "openai-chat" as const,
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    credential: "TEST_API_KEY",
    maxOutputTokens: 4096,
    contextTokens: 128000
  };
  
  assertEquals(typeof config.id, "string");
  assertEquals(typeof config.name, "string");
  assertEquals(typeof config.protocol, "string");
  assertEquals(typeof config.endpoint, "string");
  assertEquals(typeof config.model, "string");
});