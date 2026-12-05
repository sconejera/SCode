import { PolicyConfig, PermissionDecision, PermissionRule, ExtendedTool, TerminalTools, GitTools, WebSearchTools, FilesystemTools, BrowserTools } from "./types.ts";
import { Tool, ToolCall } from "../contracts.ts";

/**
 * Unified Permission Manager that combines policy engine functionality
 * with tool categorization and flexible rule matching
 */
export class PermissionManager {
  private policyConfig: PolicyConfig;
  private rules: PermissionRule[];

  constructor(policyConfig?: PolicyConfig) {
    // Initialize with provided policy config or default config
    this.policyConfig = policyConfig || this.getDefaultPolicy();
    
    // Combine explicit rules with generated rules from tool categories
    this.rules = this.generateRulesFromPolicy();
  }

  /**
   * Gets the current policy configuration
   */
  public getPolicyConfig(): PolicyConfig {
    return { ...this.policyConfig };
  }

  /**
   * Updates the policy configuration
   */
  public updatePolicyConfig(newConfig: PolicyConfig): void {
    this.policyConfig = { ...newConfig };
    this.rules = this.generateRulesFromPolicy();
  }

  /**
   * Checks if a tool call is permitted based on policy rules
   * @param tool The tool being called
   * @param call The tool call details
   * @returns The permission decision
   */
  public checkPermission(tool: Tool, call: ToolCall): PermissionDecision {
    // First check specific security rules
    const securityCheck = this.checkSecurityRules(tool, call);
    if (securityCheck !== null) {
      return securityCheck;
    }

    // Check for deny rules first (they take precedence)
    for (const rule of this.rules) {
      if (rule.effect === "deny" && this.matchesRule(tool, call, rule.pattern)) {
        return "deny";
      }
    }

    // Then check for allow rules
    for (const rule of this.rules) {
      if (rule.effect === "allow" && this.matchesRule(tool, call, rule.pattern)) {
        return "allow";
      }
    }

    // Check for prompt rules
    for (const rule of this.rules) {
      if (rule.effect === "prompt" && this.matchesRule(tool, call, rule.pattern)) {
        return "prompt";
      }
    }

    // Default to configured default permission
    return this.policyConfig.defaultPermission;
  }

  /**
   * Adds a new rule to the policy
   */
  public addRule(effect: PermissionDecision, pattern: string, description?: string): void {
    this.policyConfig.rules = this.policyConfig.rules || [];
    this.policyConfig.rules.push({ effect, pattern, description });
    this.rules = this.generateRulesFromPolicy();
  }

  /**
   * Removes a rule by pattern
   */
  public removeRule(pattern: string): void {
    if (this.policyConfig.rules) {
      this.policyConfig.rules = this.policyConfig.rules.filter(rule => rule.pattern !== pattern);
      this.rules = this.generateRulesFromPolicy();
    }
  }

  /**
   * Gets all current rules
   */
  public getRules(): PermissionRule[] {
    return [...this.rules];
  }

  /**
   * Checks security rules that override normal permission checking
   */
  private checkSecurityRules(tool: Tool, call: ToolCall): PermissionDecision | null {
    // Check for restricted commands
    if (call.args.command && typeof call.args.command === 'string') {
      const command = call.args.command.toLowerCase();
      if (this.policyConfig.securityRules.restrictedCommands.some(restricted => 
        command.includes(restricted.toLowerCase()))) {
        return "deny";
      }
    }

    // Check filesystem restrictions
    if (this.policyConfig.securityRules.restrictToFileSystem && 
        (tool.name.includes('file') || tool.name.includes('directory'))) {
      // Additional filesystem checks could be implemented here
      // For now, we rely on the tool categorization permissions
    }

    // No security violation detected
    return null;
  }

  /**
   * Generates rules from the policy configuration
   */
  private generateRulesFromPolicy(): PermissionRule[] {
    const rules: PermissionRule[] = [];

    // Add explicit rules if they exist
    if (this.policyConfig.rules) {
      rules.push(...this.policyConfig.rules);
    }

    // Generate rules from tool categories
    this.addToolCategoryRules(rules, this.policyConfig.terminalTools, 'terminal');
    this.addToolCategoryRules(rules, this.policyConfig.gitTools, 'git');
    this.addToolCategoryRules(rules, this.policyConfig.webSearchTools, 'web');
    this.addToolCategoryRules(rules, this.policyConfig.filesystemTools, 'file');
    this.addToolCategoryRules(rules, this.policyConfig.browserTools, 'browser');

    return rules;
  }

  /**
   * Adds rules for a tool category
   */
  private addToolCategoryRules(
    rules: PermissionRule[], 
    tools: TerminalTools | GitTools | WebSearchTools | FilesystemTools | BrowserTools,
    categoryPrefix: string
  ): void {
    for (const [toolName, permission] of Object.entries(tools)) {
      rules.push({
        effect: permission as PermissionDecision,
        pattern: `${categoryPrefix}_${toolName}`,
        description: `Auto-generated rule for ${categoryPrefix}_${toolName}`
      });
    }
  }

  /**
   * Checks if a tool call matches a rule pattern
   */
  private matchesRule(tool: Tool, call: ToolCall, pattern: string): boolean {
    // Simple pattern matching implementation
    if (pattern === "*") {
      return true; // Match everything
    }
    
    // Match by tool effect
    if ((tool as ExtendedTool).effect === pattern) {
      return true;
    }
    
    // Match by tool name
    if (tool.name === pattern) {
      return true;
    }
    
    // Wildcard matching for tool names
    if (pattern.endsWith("*") && tool.name.startsWith(pattern.slice(0, -1))) {
      return true;
    }
    
    // Category-based matching
    if (pattern.startsWith("category:") && (tool as ExtendedTool).category) {
      const category = pattern.split(":")[1];
      return (tool as ExtendedTool).category === category;
    }
    
    return false;
  }

  /**
   * Provides a default policy configuration
   */
  private getDefaultPolicy(): PolicyConfig {
    return {
      // Default permissions - restrictive by default
      defaultPermission: 'prompt',
      
      // Workspace scope configuration
      workspaceScope: {
        allowedPaths: ['${workspace}/**'],
        blockedPaths: [
          '${workspace}/node_modules/**',
          '${workspace}/.git/**',
          '${workspace}/dist/**',
          '${workspace}/build/**',
          '${workspace}/coverage/**',
          '${workspace}/.next/**',
          '${workspace}/out/**'
        ]
      },
      
      // Terminal tools permissions
      terminalTools: {
        terminal_create: 'allow',
        terminal_write: 'allow',
        terminal_read: 'allow',
        terminal_resize: 'allow',
        terminal_destroy: 'allow'
      },
      
      // Git tools permissions
      gitTools: {
        git_clone: 'prompt',
        git_commit: 'prompt',
        git_push: 'prompt',
        git_pull: 'allow',
        git_checkout: 'prompt',
        git_branch: 'allow',
        git_status: 'allow',
        git_log: 'allow',
        git_diff: 'allow',
        git_add: 'prompt',
        git_reset: 'prompt'
      },
      
      // Web search tools permissions
      webSearchTools: {
        web_search: 'allow',
        web_scrape: 'prompt'
      },
      
      // Filesystem tools permissions
      filesystemTools: {
        read_file: 'allow',
        write_file: 'prompt',
        delete_file: 'prompt',
        list_files: 'allow',
        create_directory: 'prompt',
        delete_directory: 'prompt',
        move_file: 'prompt',
        copy_file: 'prompt',
        file_info: 'allow'
      },
      
      // Browser tools permissions
      browserTools: {
        browser_open: 'prompt',
        browser_navigate: 'prompt',
        browser_click: 'prompt',
        browser_input: 'prompt',
        browser_extract: 'prompt',
        browser_screenshot: 'allow',
        browser_close: 'allow'
      },
      
      // Additional security rules
      securityRules: {
        // Limit file access to workspace
        restrictToFileSystem: true,
        
        // Prevent execution of potentially harmful commands
        restrictedCommands: [
          'rm -rf',
          'format',
          'dd',
          '> /dev',
          'mkfs'
        ],
        
        // Limit outbound network connections
        restrictOutboundNetwork: false,
        
        // Allow localhost connections
        allowLocalhost: true
      }
    };
  }
}