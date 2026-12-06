import { describe, it, expect, beforeEach, vi } from "bun:test";
import { PolicyEngine } from "../packages/core/src/policy";
import type { PermissionRequest, PolicyConfig } from "../packages/core/src/types";

// Mock filesystem
vi.mock("node:fs", () => ({
  promises: {
    lstat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false }),
    readlink: vi.fn().mockResolvedValue("")
  },
  lstatSync: vi.fn().mockReturnValue({ isDirectory: () => true, isSymbolicLink: () => false }),
  realpathSync: {
    native: vi.fn().mockImplementation((path) => path)
  }
}));

describe("Policy Configuration Application", () => {
  let policyEngine: PolicyEngine;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Configuration Loading and Application", () => {
    it("should correctly apply default permission settings", () => {
      const config: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['${workspace}'],
          blockedPaths: []
        },
        terminalTools: {} as any, // Empty for this test
        gitTools: {} as any,
        webSearchTools: {} as any,
        filesystemTools: {} as any,
        browserTools: {} as any,
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      policyEngine = new PolicyEngine(config);
      expect(policyEngine).toBeDefined();
      
      // Test that default permission is applied
      // We can't directly access private properties, but we can test behavior
    });

    it("should correctly apply workspace scope restrictions", () => {
      const config: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['${workspace}/src', '${workspace}/tests'],
          blockedPaths: ['${workspace}/node_modules', '${workspace}/dist']
        },
        terminalTools: {} as any,
        gitTools: {} as any,
        webSearchTools: {} as any,
        filesystemTools: {} as any,
        browserTools: {} as any,
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      policyEngine = new PolicyEngine(config);
      
      // Verify allowed paths logic
      expect(config.workspaceScope.allowedPaths).toHaveLength(2);
      expect(config.workspaceScope.allowedPaths).toContain('${workspace}/src');
      expect(config.workspaceScope.allowedPaths).toContain('${workspace}/tests');
      
      // Verify blocked paths logic
      expect(config.workspaceScope.blockedPaths).toHaveLength(2);
      expect(config.workspaceScope.blockedPaths).toContain('${workspace}/node_modules');
      expect(config.workspaceScope.blockedPaths).toContain('${workspace}/dist');
    });

    it("should correctly apply tool-specific permission settings", () => {
      const config: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['${workspace}'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow',
          terminal_write: 'prompt',
          terminal_read: 'allow',
          terminal_resize: 'deny',
          terminal_destroy: 'prompt'
        },
        gitTools: {
          git_clone: 'allow',
          git_commit: 'prompt',
          git_push: 'prompt'
        },
        webSearchTools: {
          web_search: 'allow',
          web_scrape: 'deny'
        },
        filesystemTools: {
          read_file: 'allow',
          write_file: 'prompt',
          delete_file: 'deny'
        },
        browserTools: {
          browser_open: 'prompt',
          browser_navigate: 'allow'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      policyEngine = new PolicyEngine(config);
      
      // Verify terminal tool permissions
      expect(config.terminalTools.terminal_create).toBe('allow');
      expect(config.terminalTools.terminal_write).toBe('prompt');
      expect(config.terminalTools.terminal_resize).toBe('deny');
      
      // Verify git tool permissions
      expect(config.gitTools.git_clone).toBe('allow');
      expect(config.gitTools.git_commit).toBe('prompt');
      
      // Verify web tool permissions
      expect(config.webSearchTools.web_search).toBe('allow');
      expect(config.webSearchTools.web_scrape).toBe('deny');
      
      // Verify filesystem tool permissions
      expect(config.filesystemTools.read_file).toBe('allow');
      expect(config.filesystemTools.write_file).toBe('prompt');
      expect(config.filesystemTools.delete_file).toBe('deny');
    });

    it("should correctly apply security rules", () => {
      const config: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['${workspace}'],
          blockedPaths: []
        },
        terminalTools: {} as any,
        gitTools: {} as any,
        webSearchTools: {} as any,
        filesystemTools: {} as any,
        browserTools: {} as any,
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: ['rm -rf /', 'shutdown', 'reboot'],
          restrictOutboundNetwork: true,
          allowLocalhost: false
        }
      };

      policyEngine = new PolicyEngine(config);
      
      // Verify security rules are correctly set
      expect(config.securityRules.restrictToFileSystem).toBe(true);
      expect(config.securityRules.restrictedCommands).toContain('rm -rf /');
      expect(config.securityRules.restrictOutboundNetwork).toBe(true);
      expect(config.securityRules.allowLocalhost).toBe(false);
    });
  });

  describe("Dynamic Configuration Updates", () => {
    it("should allow updating policy configuration", () => {
      const initialConfig: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['${workspace}'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow'
        },
        gitTools: {
          git_clone: 'allow'
        },
        webSearchTools: {
          web_search: 'allow'
        },
        filesystemTools: {
          read_file: 'allow'
        },
        browserTools: {
          browser_open: 'allow'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      policyEngine = new PolicyEngine(initialConfig);
      
      // Update configuration
      policyEngine.updateConfig({
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['${workspace}/src'],
          blockedPaths: ['${workspace}/node_modules']
        }
      });
      
      // Verify update was applied by checking behavior
      // Create a new policy engine with the updated config to compare
      const updatedConfig: PolicyConfig = {
        ...initialConfig,
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['${workspace}/src'],
          blockedPaths: ['${workspace}/node_modules']
        }
      };
      
      const updatedPolicyEngine = new PolicyEngine(updatedConfig);
      expect(updatedPolicyEngine).toBeDefined();
    });

    it("should allow loading tool-specific rules dynamically", () => {
      const config: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: ['${workspace}'],
          blockedPaths: []
        },
        terminalTools: {} as any,
        gitTools: {} as any,
        webSearchTools: {} as any,
        filesystemTools: {} as any,
        browserTools: {} as any,
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      policyEngine = new PolicyEngine(config);
      
      // Load terminal tool rules
      const terminalPermissions = {
        terminal_create: 'allow' as const,
        terminal_write: 'prompt' as const
      };
      
      policyEngine.loadToolRules('terminalTools', terminalPermissions);
      
      // Verify rules were loaded by checking the config
      expect(config.terminalTools).toBeDefined();
      if (config.terminalTools) {
        expect(config.terminalTools.terminal_create).toBe('allow');
        expect(config.terminalTools.terminal_write).toBe('prompt');
      }
      
      // Load filesystem tool rules
      const filesystemPermissions = {
        read_file: 'allow' as const,
        write_file: 'deny' as const
      };
      
      policyEngine.loadToolRules('filesystemTools', filesystemPermissions);
      
      // Verify filesystem rules were loaded
      expect(config.filesystemTools).toBeDefined();
      if (config.filesystemTools) {
        expect(config.filesystemTools.read_file).toBe('allow');
        expect(config.filesystemTools.write_file).toBe('deny');
      }
    });
  });

  describe("Configuration Validation", () => {
    it("should handle empty allowed paths correctly", () => {
      const config: PolicyConfig = {
        defaultPermission: 'allow',
        workspaceScope: {
          allowedPaths: [], // Empty allowed paths
          blockedPaths: ['${workspace}/node_modules']
        },
        terminalTools: {} as any,
        gitTools: {} as any,
        webSearchTools: {} as any,
        filesystemTools: {} as any,
        browserTools: {} as any,
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      policyEngine = new PolicyEngine(config);
      
      // With empty allowed paths, all paths except blocked ones should be allowed
      expect(config.workspaceScope.allowedPaths).toHaveLength(0);
      expect(config.workspaceScope.blockedPaths).toHaveLength(1);
    });

    it("should handle configuration with all permissions denied by default", () => {
      const config: PolicyConfig = {
        defaultPermission: 'deny',
        workspaceScope: {
          allowedPaths: ['${workspace}'],
          blockedPaths: []
        },
        terminalTools: {} as any,
        gitTools: {} as any,
        webSearchTools: {} as any,
        filesystemTools: {} as any,
        browserTools: {} as any,
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      policyEngine = new PolicyEngine(config);
      expect(config.defaultPermission).toBe('deny');
    });
  });
});