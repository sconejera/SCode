// Mock file to resolve permission-related import issues

// Mock for contracts
export type Tool = {
  name: string;
  description: string;
  effect: "read" | "write" | "process" | "network" | "delegate";
  schema: any;
  run: Function;
};

export type ToolCall = {
  id: string;
  name: string;
  args?: Record<string, any>;
};

// Mock for PolicyEngine
export class PolicyEngine {
  private config: any;

  constructor(config: any) {
    this.config = config;
  }

  public evaluate(tool: Tool, call: ToolCall): any {
    // Simple mock implementation
    return this.config.defaultPermission || 'prompt';
  }

  public updateConfig(config: any): void {
    this.config = { ...this.config, ...config };
  }

  public loadToolRules(category: string, permissions: any): void {
    if (!this.config[category]) {
      this.config[category] = {};
    }
    this.config[category] = { ...this.config[category], ...permissions };
  }

  public getToolRules(category: string): any {
    return this.config[category];
  }

  public getConfig(): any {
    return { ...this.config };
  }

  public isOperationRestricted(operation: string, command?: string): boolean {
    if (!this.config.securityRules) return false;
    if (this.config.securityRules.restrictedCommands && command) {
      return this.config.securityRules.restrictedCommands.some((keyword: string) => 
        command.includes(keyword));
    }
    return false;
  }
}

// Mock for DEFAULT_POLICY
export const DEFAULT_POLICY = {
  defaultPermission: 'prompt',
  workspaceScope: {
    allowedPaths: ['${workspace}/**'],
    blockedPaths: []
  },
  terminalTools: {
    terminal_create: 'allow',
    terminal_write: 'allow',
    terminal_read: 'allow',
    terminal_resize: 'allow',
    terminal_destroy: 'allow'
  },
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
  webSearchTools: {
    web_search: 'allow',
    web_scrape: 'prompt'
  },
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
  browserTools: {
    browser_open: 'prompt',
    browser_navigate: 'prompt',
    browser_click: 'prompt',
    browser_input: 'prompt',
    browser_extract: 'prompt',
    browser_screenshot: 'prompt',
    browser_close: 'prompt'
  },
  securityRules: {
    restrictToFileSystem: false,
    restrictedCommands: [],
    restrictOutboundNetwork: false,
    allowLocalhost: true
  }
};
