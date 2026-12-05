import { expect, test, describe } from "bun:test";
import { PermissionManager } from "../packages/core/src/PermissionManager.ts";
import { DEFAULT_POLICY } from "../packages/core/src/policies/default-policy.ts";
import type { Tool, ToolCall } from "../packages/core/src/contracts.ts";

describe("PermissionManager y PolicyEngine Integration", () => {
  test("debería crear PermissionManager con configuración por defecto", () => {
    const pm = new PermissionManager();
    expect(pm).toBeInstanceOf(PermissionManager);
    
    const config = pm.getPolicyConfig();
    expect(config.defaultPermission).toBe(DEFAULT_POLICY.defaultPermission);
  });

  test("debería crear PermissionManager con configuración personalizada", () => {
    const customConfig = {
      ...DEFAULT_POLICY,
      defaultPermission: 'deny' as const
    };
    
    const pm = new PermissionManager(customConfig);
    const config = pm.getPolicyConfig();
    expect(config.defaultPermission).toBe('deny');
  });

  test("debería verificar permisos para herramientas del terminal", () => {
    const pm = new PermissionManager();
    
    const terminalTool: Tool = {
      name: "terminal_create",
      description: "Create a terminal",
      effect: "process",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-1",
      name: "terminal_create",
      args: {}
    };
    
    const permission = pm.checkPermission(terminalTool, call);
    expect(permission).toBe('allow'); // Por defecto debería permitir
  });

  test("debería verificar permisos para herramientas de git", () => {
    const pm = new PermissionManager();
    
    const gitTool: Tool = {
      name: "git_commit",
      description: "Commit changes",
      effect: "process",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-2",
      name: "git_commit",
      args: {}
    };
    
    const permission = pm.checkPermission(gitTool, call);
    expect(permission).toBe('allow'); // Por defecto debería permitir
  });

  test("debería verificar permisos para herramientas de filesystem", () => {
    const pm = new PermissionManager();
    
    const fsTool: Tool = {
      name: "read_file",
      description: "Read a file",
      effect: "read",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-3",
      name: "read_file",
      args: { path: "/test/file.txt" }
    };
    
    const permission = pm.checkPermission(fsTool, call);
    expect(permission).toBe('allow'); // Por defecto debería permitir
  });

  test("debería verificar permisos para herramientas web", () => {
    const pm = new PermissionManager();
    
    const webTool: Tool = {
      name: "web_search",
      description: "Search the web",
      effect: "network",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-4",
      name: "web_search",
      args: { query: "test query" }
    };
    
    const permission = pm.checkPermission(webTool, call);
    expect(permission).toBe('allow'); // Por defecto debería permitir
  });

  test("debería verificar permisos para herramientas del navegador", () => {
    const pm = new PermissionManager();
    
    const browserTool: Tool = {
      name: "browser_open",
      description: "Open browser",
      effect: "delegate",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-5",
      name: "browser_open",
      args: { url: "https://example.com" }
    };
    
    const permission = pm.checkPermission(browserTool, call);
    expect(permission).toBe('allow'); // Por defecto debería permitir
  });

  test("debería actualizar la configuración de políticas", () => {
    const pm = new PermissionManager();
    
    // Verificar configuración inicial
    let config = pm.getPolicyConfig();
    expect(config.filesystemTools?.read_file).toBe('allow');
    
    // Actualizar configuración
    pm.updatePolicyConfig({
      filesystemTools: {
        ...config.filesystemTools,
        read_file: 'deny'
      }
    });
    
    // Verificar que la configuración se actualizó
    config = pm.getPolicyConfig();
    expect(config.filesystemTools?.read_file).toBe('deny');
  });

  test("debería actualizar las reglas de seguridad", () => {
    const pm = new PermissionManager();
    
    // Verificar reglas iniciales
    let config = pm.getPolicyConfig();
    expect(config.securityRules.restrictOutboundNetwork).toBe(false);
    
    // Actualizar reglas de seguridad
    pm.updateSecurityRules({
      restrictOutboundNetwork: true
    });
    
    // Verificar que las reglas se actualizaron
    config = pm.getPolicyConfig();
    expect(config.securityRules.restrictOutboundNetwork).toBe(true);
  });

  test("debería denegar operaciones restringidas por reglas de seguridad", () => {
    const pm = new PermissionManager();
    
    // Configurar reglas de seguridad restrictivas
    pm.updateSecurityRules({
      restrictedCommands: ["rm -rf"],
      restrictOutboundNetwork: false,
      restrictToFileSystem: false,
      allowLocalhost: true
    });
    
    const terminalTool: Tool = {
      name: "terminal_create",
      description: "Create a terminal",
      effect: "process",
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const call: ToolCall = {
      id: "test-call-6",
      name: "terminal_create",
      args: { command: "rm -rf /" }
    };
    
    const permission = pm.checkPermission(terminalTool, call);
    expect(permission).toBe('deny'); // Debería denegar debido a comando restringido
  });

  test("debería crear PermissionManager con método estático", () => {
    const pm1 = PermissionManager.withDefaultPolicy();
    const pm2 = PermissionManager.withCustomPolicy(DEFAULT_POLICY);
    
    expect(pm1).toBeInstanceOf(PermissionManager);
    expect(pm2).toBeInstanceOf(PermissionManager);
  });
});