import type { PolicyConfig } from "../../src/permissions/types";

export const DEFAULT_POLICY: PolicyConfig = {
  defaultPermission: "allow",
  workspaceScope: {
    allowedPaths: ["\${workspace}/**"],
    blockedPaths: []
  },
  terminalTools: {
    terminal_create: "allow",
    terminal_write: "prompt",
    terminal_read: "allow",
    terminal_resize: "allow",
    terminal_destroy: "prompt"
  },
  gitTools: {
    git_clone: "prompt",
    git_commit: "prompt",
    git_push: "prompt",
    git_pull: "allow",
    git_checkout: "allow",
    git_branch: "allow",
    git_status: "allow",
    git_log: "allow",
    git_diff: "allow",
    git_add: "prompt",
    git_reset: "prompt"
  },
  webSearchTools: {
    web_search: "allow",
    web_scrape: "prompt"
  },
  filesystemTools: {
    read_file: "allow",
    write_file: "prompt",
    delete_file: "prompt",
    list_files: "allow",
    create_directory: "prompt",
    delete_directory: "prompt",
    move_file: "prompt",
    copy_file: "prompt",
    file_info: "allow"
  },
  browserTools: {
    browser_open: "prompt",
    browser_navigate: "allow",
    browser_click: "prompt",
    browser_input: "prompt",
    browser_extract: "allow",
    browser_screenshot: "prompt",
    browser_close: "allow"
  },
  securityRules: {
    restrictToFileSystem: true,
    restrictedCommands: [],
    restrictOutboundNetwork: false,
    allowLocalhost: true
  }
};
