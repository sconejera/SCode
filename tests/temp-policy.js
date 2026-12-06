import { Tool, ToolCall } from "../packages/core/src/contracts.ts";

export class PolicyEngine {
  constructor(config) {
    this.config = config;
  }

  /**
   * Evaluates whether a tool call is permitted based on policy configuration
   */
  evaluate(tool, call) {
    // First check security rules that override normal permission checking
    const securityCheck = this.checkSecurityRules(tool, call);
    if (securityCheck !== null) {
      return securityCheck;
    }

    // Get permission based on tool category and specific operation
    const toolPermission = this.getToolPermission(tool, call);
    if (toolPermission !== null) {
      return toolPermission;
    }

    // Default to configured default permission
    return this.config.defaultPermission;
  }

  /**
   * Checks security rules that override normal permission checking
   */
  checkSecurityRules(tool, call) {
    // Check for restricted commands
    if (call.args && call.args.command && typeof call.args.command === 'string') {
      const command = call.args.command.toLowerCase();
      if (this.config.securityRules && this.config.securityRules.restrictedCommands && 
          this.config.securityRules.restrictedCommands.some(restricted => 
            command.includes(restricted.toLowerCase()))) {
        return "deny";
      }
    }

    // Check network restrictions
    if (this.config.securityRules && this.config.securityRules.restrictOutboundNetwork && tool.effect === "network") {
      // If restricting outbound network and allowing localhost
      if (this.config.securityRules.allowLocalhost) {
        // Check if destination is localhost
        if (call.args && call.args.url && typeof call.args.url === 'string') {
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
   * Gets the permission for a specific tool based on the policy configuration
   */
  getToolPermission(tool, call) {
    // Handle specific tool names first
    switch (tool.name) {
      // Terminal tools
      case "terminal_create":
      case "terminal_write":
      case "terminal_read":
      case "terminal_resize":
      case "terminal_destroy":
        if (this.config.terminalTools) {
          return this.config.terminalTools[tool.name];
        }
        break;
      
      // Git tools
      case "git_clone":
      case "git_commit":
      case "git_push":
      case "git_pull":
      case "git_checkout":
      case "git_branch":
      case "git_status":
      case "git_log":
      case "git_diff":
      case "git_add":
      case "git_reset":
        if (this.config.gitTools) {
          return this.config.gitTools[tool.name];
        }
        break;
      
      // Web search tools
      case "web_search":
      case "web_scrape":
        if (this.config.webSearchTools) {
          return this.config.webSearchTools[tool.name];
        }
        break;
      
      // Filesystem tools
      case "read_file":
      case "write_file":
      case "delete_file":
      case "list_files":
      case "create_directory":
      case "delete_directory":
      case "move_file":
      case "copy_file":
      case "file_info":
        if (this.config.filesystemTools) {
          return this.config.filesystemTools[tool.name];
        }
        break;
      
      // Browser tools
      case "browser_open":
      case "browser_navigate":
      case "browser_click":
      case "browser_input":
      case "browser_extract":
      case "browser_screenshot":
      case "browser_close":
        if (this.config.browserTools) {
          return this.config.browserTools[tool.name];
        }
        break;
    }
    
    // No specific permission found for this tool
    return null;
  }

  /**
   * Updates the policy configuration
   */
  updateConfig(config) {
    this.config = { ...this.config, ...config };
  }

  /**
   * Gets the current configuration
   */
  getConfig() {
    return { ...this.config };
  }
  
  /**
   * Gets the security rules
   */
  getSecurityRules() {
    return { ...this.config.securityRules };
  }
  
  /**
   * Updates the security rules
   */
  updateSecurityRules(rules) {
    this.config.securityRules = { ...this.config.securityRules, ...rules };
  }

  /**
   * Validates a permission request
   * @param request The permission request to validate
   * @returns Promise that resolves to whether the permission is granted
   */
  validatePermission(request) {
    // Return a promise that resolves synchronously for simplicity
    return Promise.resolve(this.validatePermissionSync(request));
  }
  
  /**
   * Synchronous version of validatePermission for internal use
   * @param request The permission request to validate
   * @returns Whether the permission is granted
   */
  validatePermissionSync(request) {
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
    const mockTool = {
      name: request.operation,
      description: `Operation: ${request.operation}`,
      effect: this.getEffectFromPermissionLevel(request.permissionLevel),
      schema: {},
      run: async () => ({ ok: true, output: null })
    };
    
    const mockCall = {
      id: `request-${Date.now()}`,
      name: request.operation,
      args: {
        filePath: request.filePath,
        command: request.command,
        ...request.context
      }
    };
    
    // Use the evaluate method to determine permission
    const permission = this.evaluate(mockTool, mockCall);
    
    // Return boolean (true for allow, false for deny/prompt)
    return permission === "allow";
  }
  
  /**
   * Checks if an operation is restricted by security rules
   * @param operation The operation being performed
   * @param command Optional command string for process operations
   * @returns True if operation is restricted
   */
  isOperationRestricted(operation, command) {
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
  isWithinWorkspace(filePath) {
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
  isBlockedPath(filePath) {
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
  getEffectFromPermissionLevel(level) {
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
