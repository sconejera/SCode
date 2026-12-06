import { Tool, ToolCall } from "./contracts";
import type { 
  PolicyConfig, 
  Permission, 
  TerminalTools, 
  GitTools, 
  WebSearchTools, 
  FilesystemTools, 
  BrowserTools,
  SecurityRules
} from "./permissions/types/index.ts";

/**
 * Engine responsible for evaluating policy rules to determine permissions
 * Fixed implementation that properly handles tool effects and hierarchical evaluation
 */
export class PolicyEngine {
  private config: PolicyConfig;

  constructor(config: PolicyConfig) {
    this.config = config;
  }

  /**
   * Evaluates whether a tool call is permitted based on policy configuration
   * Evaluation hierarchy:
   * 1. Specific tool rules (highest priority)
   * 2. Tool effect-based rules
   * 3. Default permission (lowest priority)
   * @param tool The tool being called
   * @param call The tool call details
   * @returns The permission decision
   */
  public evaluate(tool: Tool, call: ToolCall): Permission {
    // First check if the tool is explicitly allowed or denied in the config
    const toolPermission = this.getSpecificToolPermission(tool, call);
    if (toolPermission !== null) {
      return toolPermission;
    }

    // Second check based on tool effect
    const effectPermission = this.getEffectBasedPermission(tool, call);
    if (effectPermission !== null) {
      return effectPermission;
    }

    // Third check for security restrictions
    const securityCheck = this.checkSecurityRules(tool, call);
    if (securityCheck !== null) {
      return securityCheck;
    }

    // Default to the configured default permission
    return this.config.defaultPermission;
  }

  /**
   * Gets specific permission for a tool based on exact name matching
   * Handles naming consistency for tools with hyphens and underscores
   * @param tool The tool to check
   * @param call The tool call details
   * @returns The permission or null if not explicitly configured
   */
  private getSpecificToolPermission(tool: Tool, call: ToolCall): Permission | null {
    const operation = tool.name;
    
    // Normalize tool name for consistent matching (handle both hyphens and underscores)
    const normalizedOp = operation.replace(/-/g, '_');
    const altOp = operation.replace(/_/g, '-');
    
    // Terminal tools permissions
    if ((operation.startsWith('terminal_') || operation.startsWith('terminal-')) && this.config.terminalTools) {
      // Check direct match first
      if (operation in this.config.terminalTools) {
        return this.config.terminalTools[operation as keyof TerminalTools];
      }
      // Check normalized form
      if (normalizedOp in this.config.terminalTools) {
        return this.config.terminalTools[normalizedOp as keyof TerminalTools];
      }
      // Check alternative form
      if (altOp in this.config.terminalTools) {
        return this.config.terminalTools[altOp as keyof TerminalTools];
      }
    }
    
    // Git tools permissions
    if ((operation.startsWith('git_') || operation.startsWith('git-')) && this.config.gitTools) {
      // Check direct match first
      if (operation in this.config.gitTools) {
        return this.config.gitTools[operation as keyof GitTools];
      }
      // Check normalized form
      if (normalizedOp in this.config.gitTools) {
        return this.config.gitTools[normalizedOp as keyof GitTools];
      }
      // Check alternative form
      if (altOp in this.config.gitTools) {
        return this.config.gitTools[altOp as keyof GitTools];
      }
      
      // Special handling for git commands in terminal
      if (operation === 'terminal_create' || operation === 'terminal_write' || 
          operation === 'terminal-create' || operation === 'terminal-write') {
        const command = call.args ? ((call.args.command as string) || (call.args.cmd as string)) : undefined;
        if (command && command.startsWith('git ')) {
          const gitCmd = command.split(' ')[1];
          const gitOperation = `git_${gitCmd}`;
          const altGitOperation = `git-${gitCmd}`;
          
          // Check both forms
          if (gitOperation in this.config.gitTools) {
            return this.config.gitTools[gitOperation as keyof GitTools];
          }
          if (altGitOperation in this.config.gitTools) {
            return this.config.gitTools[altGitOperation as keyof GitTools];
          }
        }
      }
    }
    
    // Web tools permissions
    if ((operation.startsWith('web_') || operation.startsWith('web-') || 
         operation === 'web_search' || operation === 'web-search' || 
         operation === 'web_scrape' || operation === 'web-scrape') && this.config.webSearchTools) {
      // Check direct match first
      if (operation in this.config.webSearchTools) {
        return this.config.webSearchTools[operation as keyof WebSearchTools];
      }
      // Check normalized form
      if (normalizedOp in this.config.webSearchTools) {
        return this.config.webSearchTools[normalizedOp as keyof WebSearchTools];
      }
      // Check alternative form
      if (altOp in this.config.webSearchTools) {
        return this.config.webSearchTools[altOp as keyof WebSearchTools];
      }
    }
    
    // Filesystem tools permissions - FIXED: properly include read operations
    const fileOps = [
      'read_file', 'read-file', 'write_file', 'write-file', 'delete_file', 'delete-file',
      'list_files', 'list-files', 'create_directory', 'create-directory', 'delete_directory', 
      'delete-directory', 'move_file', 'move-file', 'copy_file', 'copy-file', 'file_info', 'file-info'
    ];
    if (fileOps.includes(operation) && this.config.filesystemTools) {
      // Check direct match first
      if (operation in this.config.filesystemTools) {
        return this.config.filesystemTools[operation as keyof FilesystemTools];
      }
      // Check normalized form
      if (normalizedOp in this.config.filesystemTools) {
        return this.config.filesystemTools[normalizedOp as keyof FilesystemTools];
      }
      // Check alternative form
      if (altOp in this.config.filesystemTools) {
        return this.config.filesystemTools[altOp as keyof FilesystemTools];
      }
    }
    
    // Browser tools permissions
    if ((operation.startsWith('browser_') || operation.startsWith('browser-')) && this.config.browserTools) {
      // Check direct match first
      if (operation in this.config.browserTools) {
        return this.config.browserTools[operation as keyof BrowserTools];
      }
      // Check normalized form
      if (normalizedOp in this.config.browserTools) {
        return this.config.browserTools[normalizedOp as keyof BrowserTools];
      }
      // Check alternative form
      if (altOp in this.config.browserTools) {
        return this.config.browserTools[altOp as keyof BrowserTools];
      }
    }
    
    return null;
  }

  /**
   * Gets permission based on tool effect (read/write/process/network/delegate)
   * Ensures read tools are evaluated correctly against filesystem rules
   * @param tool The tool to check
   * @param call The tool call details
   * @returns The permission or null if not covered by effect rules
   */
  private getEffectBasedPermission(tool: Tool, call: ToolCall): Permission | null {
    switch (tool.effect) {
      case "read":
        // For read operations, check filesystem read rules specifically
        if (this.config.filesystemTools?.read_file) {
          return this.config.filesystemTools.read_file;
        }
        break;
        
      case "write":
        // For write operations, check filesystem write rules specifically
        if (this.config.filesystemTools?.write_file) {
          return this.config.filesystemTools.write_file;
        }
        break;
        
      case "process":
        // Process effect tools typically relate to terminal operations
        if (this.config.terminalTools?.terminal_create) {
          return this.config.terminalTools.terminal_create;
        }
        break;
        
      case "network":
        // Check web search rules for network operations
        if (this.config.webSearchTools?.web_search) {
          return this.config.webSearchTools.web_search;
        }
        break;
        
      case "delegate":
        // Check browser rules for delegation
        if (this.config.browserTools?.browser_open) {
          return this.config.browserTools.browser_open;
        }
        break;
    }
    
    return null;
  }

  /**
   * Checks security rules that override normal permission checking
   */
  private checkSecurityRules(tool: Tool, call: ToolCall): Permission | null {
    // Check for restricted commands
    if (call.args?.command && typeof call.args.command === 'string') {
      const command = call.args.command.toLowerCase();
      if (this.config.securityRules?.restrictedCommands?.some((restricted: string) => 
        command.includes(restricted.toLowerCase()))) {
        return "deny";
      }
    }

    // Check filesystem restrictions
    if (this.config.securityRules?.restrictToFileSystem && 
        (tool.name.includes('file') || tool.name.includes('directory'))) {
      // Additional filesystem checks could be implemented here
    }

    // Check network restrictions
    if (this.config.securityRules?.restrictOutboundNetwork && tool.effect === "network") {
      // If restricting outbound network and allowing localhost
      if (this.config.securityRules.allowLocalhost) {
        // Check if destination is localhost
        if (call.args?.url && typeof call.args.url === 'string') {
          const url = call.args.url.toLowerCase();
          if (url.includes('localhost') || url.includes('127.0.0.1')) {
            return null; // Allow localhost connections
          }
        }
        return "deny"; // Deny non-localhost network connections
      }
      return "deny"; // Deny all network connections
    }

    // No security violation detected
    return null;
  }

  /**
   * Updates the policy configuration
   */
  public updateConfig(config: Partial<PolicyConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Gets the current configuration
   */
  public getConfig(): PolicyConfig {
    return { ...this.config };
  }
  
  /**
   * Gets the security rules
   */
  public getSecurityRules(): SecurityRules {
    return { ...this.config.securityRules };
  }
  
  /**
   * Updates the security rules
   */
  public updateSecurityRules(rules: Partial<SecurityRules>): void {
    this.config.securityRules = { ...this.config.securityRules, ...rules };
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
}
  /**
   * Validates a permission request
   * @param request The permission request to validate
   * @returns Promise that resolves to whether the permission is granted
   */
  /**
   * Validates a permission request
   * @param request The permission request to validate
   * @returns Promise that resolves to whether the permission is granted
   */
  public validatePermission(request: any): Promise<boolean> {
    // Return a promise that resolves synchronously for simplicity
    return Promise.resolve(this.validatePermissionSync(request));
  }
  
  /**
   * Synchronous version of validatePermission for internal use
   * @param request The permission request to validate
   * @returns Whether the permission is granted
   */
  private validatePermissionSync(request: any): boolean {
    // Check workspace scope restrictions first
    if (request.filePath && !this.isWithinWorkspace(request.filePath)) {
      return false;
    }
    
    // Check for blocked paths
    if (request.filePath && this.isBlockedPath(request.filePath)) {
      return false;
    }
    
    // Check for security restrictions that would cause immediate denial
    if (request.command && this.isOperationRestricted(request.operation, request.command)) {
      return false;
    }
    
    // Create a mock Tool and ToolCall for compatibility
    const mockTool: Tool = {
      name: request.operation,
      description: `Operation: ${request.operation}`,
      effect: this.getEffectFromPermissionLevel(request.permissionLevel),
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const mockCall: ToolCall = {
      id: `request-${Date.now()}`,
      name: request.operation,
      args: {
        filePath: request.filePath,
        command: request.command,
        ...request.context
      }
    };
    
    // Use the evaluate method to determine permission
    const permission: Permission = this.evaluate(mockTool, mockCall);
    
    // Return boolean (true for allow, false for deny/prompt)
    return permission === "allow";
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
    
    // Check restricted commands for terminal operations
    if (this.config.securityRules.restrictedCommands && command) {
      return this.config.securityRules.restrictedCommands.some(restrictedCommand => 
        command.includes(restrictedCommand));
    }
    
    // Check shell execution restriction
    if (this.config.securityRules.shellExecution && 
        (operation === 'terminal_create' || operation === 'terminal_write')) {
      return true;
    }
    
    return false;
  }
  
  /**
   * Checks if a file path is within the allowed workspace scope
   * @param filePath The file path to check
   * @returns Whether the path is within the workspace scope
   */
  private isWithinWorkspace(filePath: string): boolean {
    // If no workspace scope is defined, allow all paths
    if (!this.config.workspaceScope || !this.config.workspaceScope.allowedPaths) {
      return true;
    }
    
    // Normalize the file path
    const normalizedPath = filePath.replace(/\\/g, "/");
    
    // Check if the path matches any allowed patterns
    return this.config.workspaceScope.allowedPaths.some(pattern => {
      // Replace ${workspace} placeholder with a generic pattern
      const normalizedPattern = pattern.replace("${workspace}", "/workspace");
      
      // Simple pattern matching (in a real implementation, you would use more robust glob matching)
      if (normalizedPattern.endsWith("/**")) {
        const prefix = normalizedPattern.slice(0, -3);
        return normalizedPath.startsWith(prefix);
      }
      return normalizedPath === normalizedPattern || normalizedPath.startsWith(normalizedPattern + "/");
    });
  }
  
  /**
   * Checks if a file path is blocked
   * @param filePath The file path to check
   * @returns Whether the path is blocked
   */
  private isBlockedPath(filePath: string): boolean {
    // If no blocked paths are defined, no paths are blocked
    if (!this.config.workspaceScope || !this.config.workspaceScope.blockedPaths) {
      return false;
    }
    
    // Normalize the file path
    const normalizedPath = filePath.replace(/\\/g, "/");
    
    // Check if the path matches any blocked patterns
    return this.config.workspaceScope.blockedPaths.some(pattern => {
      // Replace ${workspace} placeholder with a generic pattern
      const normalizedPattern = pattern.replace("${workspace}", "/workspace");
      
      // Simple pattern matching (in a real implementation, you would use more robust glob matching)
      if (normalizedPattern.endsWith("/**")) {
        const prefix = normalizedPattern.slice(0, -3);
        return normalizedPath.startsWith(prefix);
      }
      return normalizedPath === normalizedPattern || normalizedPath.startsWith(normalizedPattern + "/");
    });
  }
  
  /**
   * Maps PermissionLevel to ToolEffect for compatibility
   */
  private getEffectFromPermissionLevel(level: string): Tool["effect"] {
    switch (level) {
      case "read":
        return "read";
      case "write":
        return "write";
      case "execute":
        return "process";
      default:
        return "read";
    }
  }
}
