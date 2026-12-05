import { Tool, ToolCall } from "./contracts.ts";
import type { 
  PolicyConfig, 
  TerminalTools, 
  GitTools, 
  WebSearchTools, 
  FilesystemTools, 
  BrowserTools,
  Permission
} from "./policies/types.ts";

export type { Permission };

/**
 * Engine responsible for evaluating policy rules to determine permissions
 * Simplified implementation that focuses on tool-specific permissions
 */
export class PolicyEngine {
  private config: PolicyConfig;

  constructor(config: PolicyConfig) {
    this.config = config;
  }

  /**
   * Evaluates whether a tool call is permitted based on policy configuration
   * @param tool The tool being called
   * @param call The tool call details
   * @returns The permission decision
   */
  public evaluate(tool: Tool, call: ToolCall): Permission {
    // First check if the tool is explicitly allowed or denied in the config
    const toolPermission = this.getToolPermission(tool, call);
    if (toolPermission !== null) {
      return toolPermission;
    }

    // Check for security restrictions
    const command = call.args ? ((call.args.command as string) || (call.args.cmd as string)) : undefined;
    if (this.isOperationRestricted(tool.name, command)) {
      return 'deny';
    }

    // Default to the configured default permission
    return this.config.defaultPermission;
  }

  /**
   * Gets the permission for a specific tool based on the policy configuration
   * @param tool The tool to check
   * @param call The tool call details (used for specific command checking)
   * @returns The permission or null if not explicitly configured
   */
  private getToolPermission(tool: Tool, call: ToolCall): Permission | null {
    const operation = tool.name;
    
    // Terminal tools permissions
    if (operation.startsWith('terminal_') && this.config.terminalTools) {
      if (operation in this.config.terminalTools) {
        return this.config.terminalTools[operation as keyof TerminalTools];
      }
    }
    
    // Git tools permissions
    if (operation.startsWith('git_') && this.config.gitTools) {
      if (operation in this.config.gitTools) {
        return this.config.gitTools[operation as keyof GitTools];
      }
      
      // Special handling for git commands in terminal
      if (operation === 'terminal_create' || operation === 'terminal_write') {
        const command = call.args ? ((call.args.command as string) || (call.args.cmd as string)) : undefined;
        if (command && command.startsWith('git ')) {
          const gitCmd = command.split(' ')[1];
          const gitOperation = `git_${gitCmd}`;
          if (gitOperation in this.config.gitTools) {
            return this.config.gitTools[gitOperation as keyof GitTools];
          }
        }
      }
    }
    
    // Web tools permissions
    if ((operation.startsWith('web_') || operation === 'web_search' || operation === 'web_scrape') 
        && this.config.webSearchTools) {
      if (operation in this.config.webSearchTools) {
        return this.config.webSearchTools[operation as keyof WebSearchTools];
      }
    }
    
    // Filesystem tools permissions
    const fileOps = ['read_file', 'write_file', 'delete_file', 'list_files', 
                     'create_directory', 'delete_directory', 'move_file', 'copy_file', 'file_info'];
    if (fileOps.includes(operation) && this.config.filesystemTools) {
      if (operation in this.config.filesystemTools) {
        return this.config.filesystemTools[operation as keyof FilesystemTools];
      }
    }
    
    // Browser tools permissions
    if (operation.startsWith('browser_') && this.config.browserTools) {
      if (operation in this.config.browserTools) {
        return this.config.browserTools[operation as keyof BrowserTools];
      }
    }
    
    return null;
  }

  /**
   * Updates the policy configuration
   * @param config The new policy configuration
   */
  public updateConfig(config: Partial<PolicyConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Loads tool-specific rules
   * @param toolCategory The category of tools
   * @param permissions The permissions for that category
   */
  public loadToolRules(
    toolCategory: string, 
    permissions: Partial<Record<string, Permission>>
  ): void {
    switch (toolCategory) {
      case 'terminalTools':
        this.config.terminalTools = { ...this.config.terminalTools, ...permissions } as TerminalTools;
        break;
      case 'gitTools':
        this.config.gitTools = { ...this.config.gitTools, ...permissions } as GitTools;
        break;
      case 'webSearchTools':
        this.config.webSearchTools = { ...this.config.webSearchTools, ...permissions } as WebSearchTools;
        break;
      case 'filesystemTools':
        this.config.filesystemTools = { ...this.config.filesystemTools, ...permissions } as FilesystemTools;
        break;
      case 'browserTools':
        this.config.browserTools = { ...this.config.browserTools, ...permissions } as BrowserTools;
        break;
      default:
        console.warn(`Unknown tool category: ${toolCategory}`);
    }
  }

  /**
   * Gets tool rules for a specific category
   * @param toolCategory The category of tools
   * @returns The permissions for that category or undefined
   */
  public getToolRules(toolCategory: string): Record<string, Permission> | undefined {
    switch (toolCategory) {
      case 'terminalTools':
        return this.config.terminalTools;
      case 'gitTools':
        return this.config.gitTools;
      case 'webSearchTools':
        return this.config.webSearchTools;
      case 'filesystemTools':
        return this.config.filesystemTools;
      case 'browserTools':
        return this.config.browserTools;
      default:
        return undefined;
    }
  }

  /**
   * Checks if an operation is restricted by security rules
   * @param operation The operation being performed
   * @param command Optional command string for process operations
   * @returns True if operation is restricted
   */
  public isOperationRestricted(operation: string, command?: string): boolean {
    // Check if security rules exist
    if (!this.config.securityRules) {
      return false;
    }
    
    // Check restricted keywords
    if (this.config.securityRules.restrictedKeywords && command) {
      return this.config.securityRules.restrictedKeywords.some(keyword => 
        command.includes(keyword));
    }
    
    // Check shell execution restriction
    if (this.config.securityRules.shellExecution && 
        (operation === 'terminal_create' || operation === 'terminal_write')) {
      return true;
    }
    
    return false;
  }

  /**
   * Gets the current configuration
   * @returns The current policy configuration
   */
  public getConfig(): PolicyConfig {
    return { ...this.config };
  }
}