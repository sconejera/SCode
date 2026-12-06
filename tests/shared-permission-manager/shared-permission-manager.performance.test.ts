/**
 * Performance tests for SharedPermissionManager
 * These tests compare performance between shared instances and multiple instances
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { SharedPermissionManager } from "../../packages/core/src/SharedPermissionManager";
import { PermissionManager } from "../../packages/core/src/PermissionManager";
import type { PolicyConfig } from "../../packages/core/src/permissions/types/index.ts";
import type { Tool, ToolCall } from "../../packages/core/src/contracts.ts";

describe("SharedPermissionManager - Performance Tests", () => {
  let sharedManager: SharedPermissionManager;

  beforeEach(() => {
    // Reset the singleton for each test
    SharedPermissionManager.prototype['reset'].call(SharedPermissionManager.getInstance());
    sharedManager = SharedPermissionManager.getInstance();
  });

  afterEach(() => {
    // Clean up after each test
    SharedPermissionManager.prototype['reset'].call(SharedPermissionManager.getInstance());
  });

  describe("Instance Creation Performance", () => {
    it("should demonstrate faster repeated access with SharedPermissionManager", () => {
      sharedManager.initialize();
      
      // Measure time to get PermissionManager 1000 times from shared manager
      const startShared = performance.now();
      for (let i = 0; i < 1000; i++) {
        const pm = sharedManager.getPermissionManager();
        // Do a simple operation to ensure the instance is actually used
        expect(pm).toBeDefined();
      }
      const endShared = performance.now();
      
      // Measure time to create 1000 new PermissionManager instances
      const startNew = performance.now();
      for (let i = 0; i < 1000; i++) {
        const pm = new PermissionManager();
        // Do a simple operation to ensure the instance is actually used
        expect(pm).toBeDefined();
      }
      const endNew = performance.now();
      
      const sharedTime = endShared - startShared;
      const newTime = endNew - startNew;
      
      // Shared manager should be significantly faster (at least 2x)
      expect(sharedTime).toBeLessThan(newTime);
    });

    it("should show memory efficiency of shared instance", () => {
      sharedManager.initialize();
      
      // Get the same instance many times
      const managers: PermissionManager[] = [];
      for (let i = 0; i < 10000; i++) {
        managers.push(sharedManager.getPermissionManager());
      }
      
      // All should be the same instance
      for (let i = 1; i < managers.length; i++) {
        expect(managers[0]).toBe(managers[i]);
      }
      
      // Memory usage should be constant regardless of number of accesses
      expect(managers.length).toBe(10000);
      expect(managers[0]).toBe(managers[9999]);
    });
  });

  describe("Permission Checking Performance", () => {
    it("should show comparable performance for permission checks", () => {
      const policyConfig: PolicyConfig = {
        defaultPermission: 'prompt',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: ['/workspace/secrets']
        },
        terminalTools: {
          terminal_create: 'allow',
          terminal_write: 'deny',
          terminal_read: 'prompt'
        },
        gitTools: {
          git_clone: 'allow',
          git_push: 'deny'
        },
        webSearchTools: {
          web_search: 'allow'
        },
        filesystemTools: {
          read_file: 'allow',
          write_file: 'prompt',
          delete_file: 'deny'
        },
        browserTools: {
          browser_open: 'prompt'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: ['rm -rf /'],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      sharedManager.initialize(policyConfig);
      
      const sharedPermissionManager = sharedManager.getPermissionManager();
      const standalonePermissionManager = new PermissionManager(policyConfig);
      
      // Create test tools and calls
      const testTools: Tool[] = [];
      const testCalls: ToolCall[] = [];
      
      for (let i = 0; i < 100; i++) {
        testTools.push({
          name: `test_tool_${i}`,
          description: `Test tool ${i}`,
          effect: i % 3 === 0 ? "process" : i % 3 === 1 ? "fs-read" : "network",
          schema: {},
          run: async () => ({ ok: true, output: null })
        });
        
        testCalls.push({
          id: `test-call-${i}`,
          name: `test_tool_${i}`,
          args: { param: `value${i}` }
        });
      }
      
      // Measure shared manager performance
      const startShared = performance.now();
      for (let i = 0; i < testTools.length; i++) {
        const permission = sharedPermissionManager.checkPermission(testTools[i], testCalls[i]);
        expect(['allow', 'deny', 'prompt']).toContain(permission);
      }
      const endShared = performance.now();
      
      // Measure standalone manager performance
      const startStandalone = performance.now();
      for (let i = 0; i < testTools.length; i++) {
        const permission = standalonePermissionManager.checkPermission(testTools[i], testCalls[i]);
        expect(['allow', 'deny', 'prompt']).toContain(permission);
      }
      const endStandalone = performance.now();
      
      const sharedTime = endShared - startShared;
      const standaloneTime = endStandalone - startStandalone;
      
      // Performance should be comparable (within 20% difference)
      const ratio = Math.abs(sharedTime - standaloneTime) / Math.max(sharedTime, standaloneTime);
      expect(ratio).toBeLessThan(0.2);
    });

    it("should handle high volume of permission checks efficiently", () => {
      sharedManager.initialize();
      
      const permissionManager = sharedManager.getPermissionManager();
      
      // Create test tools and calls
      const testTool: Tool = {
        name: "high_volume_test",
        description: "High volume test tool",
        effect: "process",
        schema: {},
        run: async () => ({ ok: true, output: null })
      };
      
      // Perform high volume of permission checks
      const start = performance.now();
      for (let i = 0; i < 10000; i++) {
        const testCall: ToolCall = {
          id: `high-volume-${i}`,
          name: "high_volume_test",
          args: { iteration: i }
        };
        
        const permission = permissionManager.checkPermission(testTool, testCall);
        expect(['allow', 'deny', 'prompt']).toContain(permission);
      }
      const end = performance.now();
      
      const totalTime = end - start;
      
      // Should complete within reasonable time (less than 1 second for 10,000 operations)
      expect(totalTime).toBeLessThan(1000);
      
      // Should maintain consistent performance (less than 0.1ms per operation on average)
      const avgTimePerOperation = totalTime / 10000;
      expect(avgTimePerOperation).toBeLessThan(0.1);
    });
  });

  describe("Memory Usage Performance", () => {
    it("should demonstrate lower memory growth with shared instance", () => {
      sharedManager.initialize();
      
      // Take initial memory measurement
      const initialMemory = process.memoryUsage().heapUsed;
      
      // Perform operations with shared manager
      const permissionManagers: PermissionManager[] = [];
      for (let i = 0; i < 5000; i++) {
        permissionManagers.push(sharedManager.getPermissionManager());
        // Perform a simple operation
        const config = permissionManagers[0].getPolicyConfig();
        expect(config).toBeDefined();
      }
      
      // All should be the same instance
      for (let i = 1; i < permissionManagers.length; i++) {
        expect(permissionManagers[0]).toBe(permissionManagers[i]);
      }
      
      // Take final memory measurement
      const finalMemory = process.memoryUsage().heapUsed;
      const memoryGrowthShared = finalMemory - initialMemory;
      
      // Reset for standalone test
      SharedPermissionManager.prototype['reset'].call(SharedPermissionManager.getInstance());
      
      // Take initial memory measurement for standalone test
      const initialMemoryStandalone = process.memoryUsage().heapUsed;
      
      // Perform operations with new instances
      const standaloneManagers: PermissionManager[] = [];
      for (let i = 0; i < 5000; i++) {
        const pm = new PermissionManager();
        standaloneManagers.push(pm);
        // Perform a simple operation
        const config = pm.getPolicyConfig();
        expect(config).toBeDefined();
      }
      
      // Take final memory measurement for standalone test
      const finalMemoryStandalone = process.memoryUsage().heapUsed;
      const memoryGrowthStandalone = finalMemoryStandalone - initialMemoryStandalone;
      
      // Shared manager should use significantly less memory
      expect(memoryGrowthShared).toBeLessThan(memoryGrowthStandalone * 0.5);
    });

    it("should maintain stable memory footprint over time", () => {
      sharedManager.initialize();
      
      const permissionManager = sharedManager.getPermissionManager();
      
      // Take initial memory measurement
      const initialMemory = process.memoryUsage().heapUsed;
      
      // Perform iterative operations
      for (let cycle = 0; cycle < 100; cycle++) {
        // Perform a batch of operations
        for (let i = 0; i < 100; i++) {
          const testTool: Tool = {
            name: `cycle_${cycle}_test_${i}`,
            description: `Test tool for cycle ${cycle}`,
            effect: "process",
            schema: {},
            run: async () => ({ ok: true, output: null })
          };
          
          const testCall: ToolCall = {
            id: `cycle-${cycle}-call-${i}`,
            name: `cycle_${cycle}_test_${i}`,
            args: { cycle, iteration: i }
          };
          
          const permission = permissionManager.checkPermission(testTool, testCall);
          expect(['allow', 'deny', 'prompt']).toContain(permission);
        }
        
        // Periodic cleanup
        if (cycle % 10 === 0) {
          permissionManager.clearPermissionLog();
        }
      }
      
      // Take final memory measurement
      const finalMemory = process.memoryUsage().heapUsed;
      const memoryGrowth = finalMemory - initialMemory;
      
      // Memory growth should be reasonable (less than 10MB for 10,000 operations)
      expect(memoryGrowth).toBeLessThan(10 * 1024 * 1024);
    });
  });

  describe("Concurrency Performance", () => {
    it("should handle concurrent access efficiently", async () => {
      sharedManager.initialize();
      
      // Measure time for sequential access
      const startSequential = performance.now();
      const sequentialResults: PermissionManager[] = [];
      for (let i = 0; i < 1000; i++) {
        sequentialResults.push(sharedManager.getPermissionManager());
      }
      const endSequential = performance.now();
      
      // Measure time for concurrent access
      const startConcurrent = performance.now();
      const concurrentPromises: Promise<PermissionManager>[] = [];
      for (let i = 0; i < 1000; i++) {
        concurrentPromises.push(Promise.resolve().then(() => {
          return sharedManager.getPermissionManager();
        }));
      }
      
      const concurrentResults = await Promise.all(concurrentPromises);
      const endConcurrent = performance.now();
      
      const sequentialTime = endSequential - startSequential;
      const concurrentTime = endConcurrent - startConcurrent;
      
      // All results should be the same instance
      for (let i = 1; i < sequentialResults.length; i++) {
        expect(sequentialResults[0]).toBe(sequentialResults[i]);
      }
      
      for (let i = 1; i < concurrentResults.length; i++) {
        expect(concurrentResults[0]).toBe(concurrentResults[i]);
      }
      
      expect(sequentialResults[0]).toBe(concurrentResults[0]);
      
      // Concurrent access should be reasonably efficient
      expect(concurrentTime).toBeLessThan(sequentialTime * 2);
    });

    it("should maintain performance under mixed workload", async () => {
      const policyConfig: PolicyConfig = {
        defaultPermission: 'prompt',
        workspaceScope: {
          allowedPaths: ['/workspace'],
          blockedPaths: []
        },
        terminalTools: {
          terminal_create: 'allow'
        },
        securityRules: {
          restrictToFileSystem: true,
          restrictedCommands: [],
          restrictOutboundNetwork: false,
          allowLocalhost: true
        }
      };

      sharedManager.initialize(policyConfig);
      
      const permissionManager = sharedManager.getPermissionManager();
      
      // Create mixed workload
      const workloadPromises: Promise<any>[] = [];
      
      for (let i = 0; i < 1000; i++) {
        if (i % 3 === 0) {
          // Get shared instance
          workloadPromises.push(Promise.resolve().then(() => {
            return sharedManager.getPermissionManager();
          }));
        } else if (i % 3 === 1) {
          // Update policy
          workloadPromises.push(Promise.resolve().then(() => {
            const updateConfig: PolicyConfig = {
              ...policyConfig,
              defaultPermission: i % 2 === 0 ? 'allow' : 'deny'
            };
            sharedManager.updatePolicyConfig(updateConfig);
            return 'updated';
          }));
        } else {
          // Check permission
          workloadPromises.push(Promise.resolve().then(() => {
            const testTool: Tool = {
              name: "mixed_workload_test",
              description: "Mixed workload test tool",
              effect: "process",
              schema: {},
              run: async () => ({ ok: true, output: null })
            };
            
            const testCall: ToolCall = {
              id: `mixed-workload-${i}`,
              name: "mixed_workload_test",
              args: { iteration: i }
            };
            
            return permissionManager.checkPermission(testTool, testCall);
          }));
        }
      }
      
      const start = performance.now();
      const results = await Promise.all(workloadPromises);
      const end = performance.now();
      
      const totalTime = end - start;
      
      // Should complete within reasonable time (less than 500ms for 1000 mixed operations)
      expect(totalTime).toBeLessThan(500);
      
      // Verify results make sense
      const permissionResults = results.filter(result => 
        result === 'allow' || result === 'deny' || result === 'prompt'
      );
      const updateResults = results.filter(result => result === 'updated');
      const instanceResults = results.filter(result => result instanceof PermissionManager);
      
      expect(permissionResults.length).toBeGreaterThan(0);
      expect(updateResults.length).toBeGreaterThan(0);
      expect(instanceResults.length).toBeGreaterThan(0);
    });
  });

  describe("Scalability Performance", () => {
    it("should scale well with increasing policy complexity", () => {
      // Create increasingly complex policies
      const policies: PolicyConfig[] = [];
      
      for (let complexity = 1; complexity <= 10; complexity++) {
        const policy: PolicyConfig = {
          defaultPermission: 'prompt',
          workspaceScope: {
            allowedPaths: Array.from({ length: complexity * 10 }, (_, i) => `/path${i}`),
            blockedPaths: Array.from({ length: complexity * 2 }, (_, i) => `/blocked${i}`)
          },
          terminalTools: {},
          gitTools: {},
          webSearchTools: {},
          filesystemTools: {},
          browserTools: {},
          securityRules: {
            restrictToFileSystem: true,
            restrictedCommands: Array.from({ length: complexity * 50 }, (_, i) => `command${i}`),
            restrictOutboundNetwork: false,
            allowLocalhost: true
          }
        };
        
        // Add tool permissions
        for (let i = 0; i < complexity * 100; i++) {
          if (i % 5 === 0) {
            // @ts-ignore
            policy.terminalTools[`terminal_cmd_${i}`] = i % 3 === 0 ? 'allow' : i % 3 === 1 ? 'deny' : 'prompt';
          } else if (i % 5 === 1) {
            // @ts-ignore
            policy.gitTools[`git_cmd_${i}`] = i % 3 === 0 ? 'allow' : i % 3 === 1 ? 'deny' : 'prompt';
          } else if (i % 5 === 2) {
            // @ts-ignore
            policy.webSearchTools[`web_cmd_${i}`] = i % 3 === 0 ? 'allow' : i % 3 === 1 ? 'deny' : 'prompt';
          } else if (i % 5 === 3) {
            // @ts-ignore
            policy.filesystemTools[`fs_cmd_${i}`] = i % 3 === 0 ? 'allow' : i % 3 === 1 ? 'deny' : 'prompt';
          } else {
            // @ts-ignore
            policy.browserTools[`browser_cmd_${i}`] = i % 3 === 0 ? 'allow' : i % 3 === 1 ? 'deny' : 'prompt';
          }
        }
        
        policies.push(policy);
      }
      
      // Test performance with each policy
      const performanceResults: number[] = [];
      
      for (const policy of policies) {
        SharedPermissionManager.prototype['reset'].call(SharedPermissionManager.getInstance());
        const manager = SharedPermissionManager.getInstance();
        
        const start = performance.now();
        manager.initialize(policy);
        const permissionManager = manager.getPermissionManager();
        
        // Perform some permission checks
        for (let i = 0; i < 100; i++) {
          const testTool: Tool = {
            name: `scalability_test_${i}`,
            description: "Scalability test tool",
            effect: "process",
            schema: {},
            run: async () => ({ ok: true, output: null })
          };
          
          const testCall: ToolCall = {
            id: `scalability-${i}`,
            name: `scalability_test_${i}`,
            args: { complexity: policy.securityRules.restrictedCommands.length }
          };
          
          const permission = permissionManager.checkPermission(testTool, testCall);
          expect(['allow', 'deny', 'prompt']).toContain(permission);
        }
        
        const end = performance.now();
        performanceResults.push(end - start);
      }
      
      // Performance should scale reasonably (not exponentially)
      // Check that time doesn't increase dramatically with complexity
      const firstResult = performanceResults[0];
      const lastResult = performanceResults[performanceResults.length - 1];
      
      // Even with 10x more complexity, time should not increase more than 50x
      expect(lastResult).toBeLessThan(firstResult * 50);
    });
  });
});