import { expect, test, describe } from "bun:test";
import { PolicyEngine } from "../packages/core/src/PolicyEngine.ts";
import { DEFAULT_POLICY } from "../packages/core/src/policies/default-policy.ts";
import type { Tool, ToolCall } from "../packages/core/src/contracts.ts";

describe("PolicyEngine con configuración H3", () => {
  test("debería crear PolicyEngine con configuración H3", () => {
    const engine = new PolicyEngine(DEFAULT_POLICY);
    expect(engine).toBeInstanceOf(PolicyEngine);
    
    const config = engine.getConfig();
    expect(config.defaultPermission).toBe(DEFAULT_POLICY.defaultPermission);
  });

  test("debería evaluar permisos para comandos de git en terminal", () => {
    const engine = new PolicyEngine(DEFAULT_POLICY);
    
    const terminalTool: Tool = {
      name: "terminal_write",
      description: "Write to terminal",
      effect: "process",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-1",
      name: "terminal_write",
      args: { command: "git commit -m 'test commit'" }
    };
    
    const permission = engine.evaluate(terminalTool, call);
    expect(permission).toBe('allow'); // Por defecto debería permitir
  });

  test("debería obtener y actualizar reglas de seguridad", () => {
    const engine = new PolicyEngine(DEFAULT_POLICY);
    
    // Obtener reglas iniciales
    const initialRules = engine.getSecurityRules();
    expect(initialRules.restrictToFileSystem).toBe(true);
    
    // Actualizar reglas
    engine.updateSecurityRules({
      restrictToFileSystem: false
    });
    
    // Verificar actualización
    const updatedRules = engine.getSecurityRules();
    expect(updatedRules.restrictToFileSystem).toBe(false);
  });

  test("debería manejar correctamente las categorías de herramientas", () => {
    const engine = new PolicyEngine(DEFAULT_POLICY);
    
    // Verificar que todas las categorías de herramientas están presentes
    const config = engine.getConfig();
    expect(config.terminalTools).toBeDefined();
    expect(config.gitTools).toBeDefined();
    expect(config.webSearchTools).toBeDefined();
    expect(config.filesystemTools).toBeDefined();
    expect(config.browserTools).toBeDefined();
  });

  test("debería denegar comandos restringidos", () => {
    // Crear configuración con comandos restringidos
    const restrictedConfig = {
      ...DEFAULT_POLICY,
      securityRules: {
        ...DEFAULT_POLICY.securityRules,
        restrictedCommands: ["rm -rf", "format", "dd"]
      }
    };
    
    const engine = new PolicyEngine(restrictedConfig);
    
    const terminalTool: Tool = {
      name: "terminal_create",
      description: "Create a terminal",
      effect: "process",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-2",
      name: "terminal_create",
      args: { command: "rm -rf /system" }
    };
    
    const permission = engine.evaluate(terminalTool, call);
    expect(permission).toBe('deny'); // Debería denegar comando restringido
  });

  test("debería aplicar reglas de red correctamente", () => {
    // Crear configuración con restricciones de red
    const networkRestrictedConfig = {
      ...DEFAULT_POLICY,
      securityRules: {
        ...DEFAULT_POLICY.securityRules,
        restrictOutboundNetwork: true,
        allowLocalhost: true
      }
    };
    
    const engine = new PolicyEngine(networkRestrictedConfig);
    
    const webTool: Tool = {
      name: "web_search",
      description: "Search the web",
      effect: "network",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    // Probar conexión externa (debería ser denegada)
    const externalCall: ToolCall = {
      id: "test-call-3",
      name: "web_search",
      args: { url: "https://google.com", query: "test" }
    };
    
    const externalPermission = engine.evaluate(webTool, externalCall);
    expect(externalPermission).toBe('deny');
    
    // Probar conexión localhost (debería ser permitida)
    const localCall: ToolCall = {
      id: "test-call-4",
      name: "web_search",
      args: { url: "http://localhost:3000", query: "test" }
    };
    
    const localPermission = engine.evaluate(webTool, localCall);
    expect(localPermission).toBe('allow');
  });
});