// Test específico para verificar el manejo de errores 403 en las conexiones
import { expect, test } from "bun:test";
import { probeTools } from "../packages/providers/src/index.ts";
import { validateProfile } from "../packages/providers/src/profile.ts";

// Creamos un perfil de prueba
const testProfile = validateProfile({
  id: "test-403-profile",
  protocol: "openai-chat",
  endpoint: "https://api.openai.com/v1",
  model: "gpt-3.5-turbo",
  maxOutputTokens: 1000,
  credential: "TEST_API_KEY"
});

test("Verificar que los errores 403 se manejan como 'blocked' en probing", async () => {
  // Creamos un mock server que devuelve 403
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      return new Response("Forbidden", { status: 403 });
    }
  });

  try {
    // Creamos un perfil que apunte a nuestro mock server
    const profile = validateProfile({
      ...testProfile,
      endpoint: server.url.href,
      id: "mock-403-profile"
    });

    // Probamos la función probeTools
    const result = await probeTools(profile, "fake-key", new AbortController().signal);
    
    // Verificamos que el estado sea "blocked" y no "unsupported"
    expect(result.status).toBe("blocked");
    expect(result.source).toContain("403");
  } finally {
    await server.stop(true);
  }
});

export {};