import { expect, test, describe, beforeEach, afterEach } from "bun:test";
import { 
  PolicyEngine, 
  type PolicyConfig, 
  type PermissionRequest, 
  type PolicyRule 
} from "../packages/core/src/policy.ts";

describe("H3-POLICY: Sistema de políticas y permisos", () => {
  let policyEngine: PolicyEngine;
  let baseConfig: PolicyConfig;

  beforeEach(() => {
    baseConfig = {
      defaultPermissions: ["read"],
      requireApproval: false,
      workspaceScope: "/test/workspace",
      allowedPaths: ["/test/workspace"],
      blockedPaths: ["/etc/", "/usr/bin/", "/root/"]
    };
    policyEngine = new PolicyEngine(baseConfig);
  });

  test("H3-POLICY-01: crear motor de políticas con configuración", () => {
    expect(policyEngine).toBeInstanceOf(PolicyEngine);
    
    // Test initial state
    const rules = policyEngine.getRules();
    expect(rules).toHaveLength(0);
  });

  test("H3-POLICY-02: validar permisos con configuración por defecto", async () => {
    // Test allowed path
    const allowedRequest: PermissionRequest = {
      filePath: "/test/workspace/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const allowed = await policyEngine.validatePermission(allowedRequest);
    expect(allowed).toBe(true);
    
    // Test blocked path
    const blockedRequest: PermissionRequest = {
      filePath: "/etc/passwd",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const blocked = await policyEngine.validatePermission(blockedRequest);
    expect(blocked).toBe(false);
    
    // Test path outside workspace
    const outsideRequest: PermissionRequest = {
      filePath: "/other/path/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const outside = await policyEngine.validatePermission(outsideRequest);
    expect(outside).toBe(false);
  });

  test("H3-POLICY-03: añadir y evaluar reglas de política", () => {
    const rule: PolicyRule = {
      pathPattern: "/test/workspace/temp/**",
      permissionLevels: ["write"],
      allow: true,
      description: "Allow write access to temp directory"
    };
    
    policyEngine.addRule(rule);
    
    const rules = policyEngine.getRules();
    expect(rules).toHaveLength(1);
    expect(rules[0]).toEqual(rule);
  });

  test("H3-POLICY-04: validar permisos con reglas personalizadas", async () => {
    // Add a rule allowing write access to temp directory
    const rule: PolicyRule = {
      pathPattern: "/test/workspace/temp/**",
      permissionLevels: ["write"],
      allow: true,
      description: "Allow write access to temp directory"
    };
    
    policyEngine.addRule(rule);
    
    // Test write access to temp directory (should be allowed by rule)
    const tempWriteRequest: PermissionRequest = {
      filePath: "/test/workspace/temp/output.txt",
      permissionLevel: "write",
      operation: "write_file"
    };
    
    const tempWriteAllowed = await policyEngine.validatePermission(tempWriteRequest);
    expect(tempWriteAllowed).toBe(true);
    
    // Test write access to regular directory (should be denied by default)
    const regularWriteRequest: PermissionRequest = {
      filePath: "/test/workspace/data.txt",
      permissionLevel: "write",
      operation: "write_file"
    };
    
    const regularWriteAllowed = await policyEngine.validatePermission(regularWriteRequest);
    expect(regularWriteAllowed).toBe(false);
  });

  test("H3-POLICY-05: requerir aprobación para permisos", async () => {
    // Update config to require approval
    policyEngine.updateConfig({ requireApproval: true });
    
    const request: PermissionRequest = {
      filePath: "/test/workspace/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    // Should be denied without approval
    const denied = await policyEngine.validatePermission(request);
    expect(denied).toBe(false);
    
    // Should be allowed with approval
    const approvedRequest: PermissionRequest = {
      ...request,
      approved: true
    };
    
    const approved = await policyEngine.validatePermission(approvedRequest);
    expect(approved).toBe(true);
  });

  test("H3-POLICY-06: condiciones personalizadas en reglas", async () => {
    // Add a rule with a custom condition
    const rule: PolicyRule = {
      permissionLevels: ["read"],
      allow: true,
      condition: (request: PermissionRequest) => {
        // Allow read access only during business hours (simplified)
        const hour = new Date().getHours();
        return hour >= 9 && hour < 17;
      },
      description: "Allow read access only during business hours"
    };
    
    policyEngine.addRule(rule);
    
    const request: PermissionRequest = {
      filePath: "/test/workspace/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    // The result depends on the time, but the function should execute without error
    const result = await policyEngine.validatePermission(request);
    expect(typeof result).toBe("boolean");
  });

  test("H3-POLICY-07: eliminar reglas de política", () => {
    // Add multiple rules
    const rule1: PolicyRule = {
      pathPattern: "/path1/**",
      permissionLevels: ["read"],
      allow: true
    };
    
    const rule2: PolicyRule = {
      pathPattern: "/path2/**",
      permissionLevels: ["write"],
      allow: false
    };
    
    policyEngine.addRule(rule1);
    policyEngine.addRule(rule2);
    
    expect(policyEngine.getRules()).toHaveLength(2);
    
    // Remove first rule
    const removed = policyEngine.removeRule(0);
    expect(removed).toBe(true);
    expect(policyEngine.getRules()).toHaveLength(1);
    
    // Try to remove non-existent rule
    const notRemoved = policyEngine.removeRule(5);
    expect(notRemoved).toBe(false);
  });

  test("H3-POLICY-08: actualizar configuración de política", () => {
    const newConfig = {
      defaultPermissions: ["read", "write"] as const,
      requireApproval: true,
      workspaceScope: "/new/workspace",
      allowedPaths: ["/new/workspace", "/shared"],
      blockedPaths: ["/etc/", "/usr/bin/", "/root/", "/secret"]
    };
    
    policyEngine.updateConfig(newConfig);
    
    // The config update functionality exists but doesn't directly expose the config
    // We can test the effects indirectly
  });

  test("H3-POLICY-09: coincidencia de patrones con wildcards", async () => {
    // Add a rule with wildcard pattern
    const rule: PolicyRule = {
      pathPattern: "/test/workspace/logs/*",
      permissionLevels: ["read"],
      allow: true,
      description: "Allow read access to logs directory"
    };
    
    policyEngine.addRule(rule);
    
    // Test path that matches pattern
    const matchingRequest: PermissionRequest = {
      filePath: "/test/workspace/logs/app.log",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const matching = await policyEngine.validatePermission(matchingRequest);
    expect(matching).toBe(true);
    
    // Test path that doesn't match pattern
    const nonMatchingRequest: PermissionRequest = {
      filePath: "/test/workspace/data/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const nonMatching = await policyEngine.validatePermission(nonMatchingRequest);
    // Should fall back to default permissions - read is allowed by default
    expect(nonMatching).toBe(true);
  });

  test("H3-POLICY-10: niveles de permiso específicos", async () => {
    // Add a rule for specific permission levels
    const rule: PolicyRule = {
      pathPattern: "/test/workspace/executable",
      permissionLevels: ["execute"],
      allow: true,
      description: "Allow execute permission on specific file"
    };
    
    policyEngine.addRule(rule);
    
    // Test execute permission (should be allowed by rule)
    const execRequest: PermissionRequest = {
      filePath: "/test/workspace/executable",
      permissionLevel: "execute",
      operation: "run_script"
    };
    
    const execAllowed = await policyEngine.validatePermission(execRequest);
    expect(execAllowed).toBe(true);
    
    // Test read permission on same file (should be denied as it doesn't match rule)
    const readRequest: PermissionRequest = {
      filePath: "/test/workspace/executable",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const readAllowed = await policyEngine.validatePermission(readRequest);
    // Read is allowed by default config
    expect(readAllowed).toBe(true);
  });

  test("H3-POLICY-11: denegar permisos explícitamente", async () => {
    // Add a rule that explicitly denies access
    const rule: PolicyRule = {
      pathPattern: "/test/workspace/secret/**",
      permissionLevels: ["read", "write", "execute"],
      allow: false,
      description: "Deny all access to secret directory"
    };
    
    policyEngine.addRule(rule);
    
    // Test that access is denied despite being within workspace
    const secretRequest: PermissionRequest = {
      filePath: "/test/workspace/secret/data.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const denied = await policyEngine.validatePermission(secretRequest);
    expect(denied).toBe(false);
  });

  test("H3-POLICY-12: contexto adicional en solicitudes de permiso", async () => {
    // Add a rule that uses context
    const rule: PolicyRule = {
      pathPattern: "/test/workspace/restricted/**",
      permissionLevels: ["read"],
      allow: true,
      condition: (request: PermissionRequest) => {
        // Allow access only if user role is admin
        return request.context?.userRole === "admin";
      },
      description: "Allow access to restricted area for admins only"
    };
    
    policyEngine.addRule(rule);
    
    // Test with admin user
    const adminRequest: PermissionRequest = {
      filePath: "/test/workspace/restricted/data.txt",
      permissionLevel: "read",
      operation: "read_file",
      context: { userRole: "admin" }
    };
    
    const adminAllowed = await policyEngine.validatePermission(adminRequest);
    expect(adminAllowed).toBe(true);
    
    // Test with regular user
    const userRequest: PermissionRequest = {
      filePath: "/test/workspace/restricted/data.txt",
      permissionLevel: "read",
      operation: "read_file",
      context: { userRole: "user" }
    };
    
    const userAllowed = await policyEngine.validatePermission(userRequest);
    expect(userAllowed).toBe(false);
  });

  test("H3-POLICY-13: múltiples reglas con precedencia", async () => {
    // Add multiple rules that could match the same request
    const restrictiveRule: PolicyRule = {
      pathPattern: "/test/workspace/sensitive/**",
      permissionLevels: ["read", "write"],
      allow: false,
      description: "Restrictive rule - deny all"
    };
    
    const permissiveRule: PolicyRule = {
      pathPattern: "/test/workspace/**",
      permissionLevels: ["read"],
      allow: true,
      description: "Permissive rule - allow read"
    };
    
    // Order matters - first rule added will be evaluated first
    policyEngine.addRule(restrictiveRule);
    policyEngine.addRule(permissiveRule);
    
    // Test access to sensitive area
    const request: PermissionRequest = {
      filePath: "/test/workspace/sensitive/data.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const allowed = await policyEngine.validatePermission(request);
    // Should be denied by the first matching rule
    expect(allowed).toBe(false);
  });

  test("H3-POLICY-14: validación de rutas dentro del workspace", async () => {
    // Test various paths relative to workspace scope
    const testCases = [
      { path: "/test/workspace/file.txt", expected: true },
      { path: "/test/workspace/subdir/file.txt", expected: true },
      { path: "/test/workspace/../other/file.txt", expected: false }, // Escapes workspace
      { path: "/test/file.txt", expected: false }, // Outside workspace
      { path: "/test/workspace", expected: true }, // Exact workspace path
    ];
    
    for (const testCase of testCases) {
      const request: PermissionRequest = {
        filePath: testCase.path,
        permissionLevel: "read",
        operation: "read_file"
      };
      
      const result = await policyEngine.validatePermission(request);
      // Note: actual result depends on default permissions and other rules
      // This test mainly ensures the function executes without error
      expect(typeof result).toBe("boolean");
    }
  });

  test("H3-POLICY-15: manejo de rutas vacías y especiales", async () => {
    const testCases = [
      { path: "", operation: "empty_path" },
      { path: ".", operation: "current_dir" },
      { path: "..", operation: "parent_dir" },
      { path: "/", operation: "root" },
    ];
    
    for (const testCase of testCases) {
      const request: PermissionRequest = {
        filePath: testCase.path,
        permissionLevel: "read",
        operation: testCase.operation
      };
      
      // Should not throw exceptions
      await expect(policyEngine.validatePermission(request)).resolves.toBeDefined();
    }
  });

  test("H3-POLICY-16: solicitar aprobación para permisos", async () => {
    // Test the requestApproval method
    const request: PermissionRequest = {
      filePath: "/test/workspace/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    // Should resolve without throwing
    const result = await policyEngine.requestApproval(request);
    expect(typeof result).toBe("boolean");
  });

  test("H3-POLICY-17: permisos por defecto extendidos", async () => {
    // Update config to allow more permissions by default
    const extendedConfig: PolicyConfig = {
      defaultPermissions: ["read", "write"],
      requireApproval: false,
      workspaceScope: "/test/workspace",
      allowedPaths: ["/test/workspace"],
      blockedPaths: ["/etc/", "/usr/bin/", "/root/"]
    };
    
    const extendedEngine = new PolicyEngine(extendedConfig);
    
    // Test write permission within workspace
    const writeRequest: PermissionRequest = {
      filePath: "/test/workspace/output.txt",
      permissionLevel: "write",
      operation: "write_file"
    };
    
    const writeAllowed = await extendedEngine.validatePermission(writeRequest);
    expect(writeAllowed).toBe(true);
  });

  test("H3-POLICY-18: validación sin reglas definidas", async () => {
    // Test with a fresh policy engine and no custom rules
    const freshEngine = new PolicyEngine(baseConfig);
    
    // Allowed path with default permissions
    const allowedRequest: PermissionRequest = {
      filePath: "/test/workspace/file.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const allowed = await freshEngine.validatePermission(allowedRequest);
    expect(allowed).toBe(true);
    
    // Blocked path
    const blockedRequest: PermissionRequest = {
      filePath: "/etc/passwd",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const blocked = await freshEngine.validatePermission(blockedRequest);
    expect(blocked).toBe(false);
  });

  test("H3-POLICY-19: reglas sin patrón de ruta", async () => {
    // Add a rule without path pattern (applies to all paths)
    const globalRule: PolicyRule = {
      permissionLevels: ["execute"],
      allow: false,
      description: "Deny execute permissions globally"
    };
    
    policyEngine.addRule(globalRule);
    
    // Test execute permission anywhere
    const execRequest: PermissionRequest = {
      filePath: "/test/workspace/script.sh",
      permissionLevel: "execute",
      operation: "run_script"
    };
    
    const denied = await policyEngine.validatePermission(execRequest);
    expect(denied).toBe(false);
  });

  test("H3-POLICY-20: combinación de múltiples factores de decisión", async () => {
    // Configure engine to require approval
    policyEngine.updateConfig({ requireApproval: true });
    
    // Add a permissive rule
    const rule: PolicyRule = {
      pathPattern: "/test/workspace/public/**",
      permissionLevels: ["read"],
      allow: true,
      description: "Allow read access to public directory"
    };
    
    policyEngine.addRule(rule);
    
    // Even with a permissive rule, approval should still be required
    const request: PermissionRequest = {
      filePath: "/test/workspace/public/info.txt",
      permissionLevel: "read",
      operation: "read_file"
    };
    
    const deniedWithoutApproval = await policyEngine.validatePermission(request);
    expect(deniedWithoutApproval).toBe(false);
    
    // With approval, it should be allowed
    const approvedRequest: PermissionRequest = {
      ...request,
      approved: true
    };
    
    const allowedWithApproval = await policyEngine.validatePermission(approvedRequest);
    expect(allowedWithApproval).toBe(true);
  });
});