import type { ProviderProfile } from "./profile.ts";
import type { Protocol } from "./profile.ts";

/**
 * Configuration for a detected provider
 */
export interface ProviderConfig {
  /** Unique identifier for this provider configuration */
  id: string;
  /** Protocol type for this provider */
  protocol: Protocol;
  /** API endpoint URL */
  endpoint: string;
  /** Default model to use */
  model: string;
  /** Environment variable name for API key/secret (if any) */
  credential?: string;
  /** Maximum output tokens allowed */
  maxOutputTokens: number;
  /** Total context window tokens (if known) */
  contextTokens?: number;
  /** Authentication configuration (if needed) */
  authentication?: {
    type: "sigv4";
    profile: string;
    region: string;
    service: string;
  } | {
    type: "auth0";
    domain: string;
    clientId: string;
    audience?: string;
    scope?: string;
  };
}

/**
 * Interface for provider detectors
 */
export interface ProviderDetector {
  /** Name of the detector */
  name: string;
  /** Detect available provider configurations */
  detect(): Promise<ProviderConfig[]>;
  /** Check if this detector can run on the current platform */
  isSupported(): boolean;
}

/**
 * Detector for AWS credentials and configurations
 */
export class AWSDetector implements ProviderDetector {
  name = "AWS";

  isSupported(): boolean {
    // Supported on all platforms where AWS CLI or SDK can be used
    return true;
  }

  async detect(): Promise<ProviderConfig[]> {
    const configs: ProviderConfig[] = [];
    
    try {
      // Check for AWS credentials in environment variables
      const envConfigs = this.detectFromEnvironment();
      configs.push(...envConfigs);
      
      // Check for AWS credentials in credentials file
      const fileConfigs = await this.detectFromCredentialsFile();
      configs.push(...fileConfigs);
      
      // Check for AWS SSO sessions
      const ssoConfigs = await this.detectFromSSOSessions();
      configs.push(...ssoConfigs);
    } catch (error) {
      // Silently ignore detection errors to not break the process
      console.debug(`AWS detection failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    
    return configs;
  }

  private detectFromEnvironment(): ProviderConfig[] {
    const configs: ProviderConfig[] = [];
    
    // Check for AWS credentials in environment variables
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
    
    if (accessKeyId && secretAccessKey) {
      configs.push({
        id: "aws-env",
        protocol: "anthropic",
        endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
        model: "anthropic.claude-3-5-sonnet-20241022-v1:0",
        credential: "AWS_ACCESS_KEY_ID",
        maxOutputTokens: 4096,
        contextTokens: 200000,
        authentication: {
          type: "sigv4",
          profile: "default",
          region: process.env.AWS_DEFAULT_REGION || process.env.AWS_REGION || "us-east-1",
          service: "bedrock"
        }
      });
    }
    
    return configs;
  }

  private async detectFromCredentialsFile(): Promise<ProviderConfig[]> {
    const configs: ProviderConfig[] = [];
    
    try {
      // Dynamically import node modules to avoid bundling issues
      const osModule = await import("os");
      const pathModule = await import("path");
      const fsModule = await import("fs");
      
      const homeDir = osModule.homedir();
      const credentialsPath = pathModule.join(homeDir, ".aws", "credentials");
      const configPath = pathModule.join(homeDir, ".aws", "config");
      
      if (fsModule.existsSync(credentialsPath)) {
        const credentialsContent = fsModule.readFileSync(credentialsPath, "utf-8");
        const configContent = fsModule.existsSync(configPath) ? fsModule.readFileSync(configPath, "utf-8") : "";
        
        // Parse profiles from credentials file
        const profileNames = this.parseProfiles(credentialsContent);
        
        for (const profileName of profileNames) {
          // Get region from config file or default
          const region = this.getRegionForProfile(configContent, profileName) || "us-east-1";
          
          configs.push({
            id: `aws-${profileName}`,
            protocol: "anthropic",
            endpoint: `https://bedrock-runtime.${region}.amazonaws.com`,
            model: "anthropic.claude-3-5-sonnet-20241022-v1:0",
            credential: `AWS_PROFILE_${profileName.toUpperCase()}`,
            maxOutputTokens: 4096,
            contextTokens: 200000,
            authentication: {
              type: "sigv4",
              profile: profileName,
              region,
              service: "bedrock"
            }
          });
        }
      }
    } catch (error) {
      // Ignore file reading errors
      console.debug(`Failed to read AWS credentials file: ${error instanceof Error ? error.message : String(error)}`);
    }
    
    return configs;
  }

  private async detectFromSSOSessions(): Promise<ProviderConfig[]> {
    const configs: ProviderConfig[] = [];
    
    try {
      // Dynamically import node modules to avoid bundling issues
      const osModule = await import("os");
      const pathModule = await import("path");
      const fsModule = await import("fs");
      
      const homeDir = osModule.homedir();
      const ssoSessionsPath = pathModule.join(homeDir, ".aws", "sso", "cache");
      
      if (fsModule.existsSync(ssoSessionsPath)) {
        const files = fsModule.readdirSync(ssoSessionsPath);
        const jsonFiles = files.filter(file => file.endsWith(".json"));
        
        for (const file of jsonFiles) {
          try {
            const filePath = pathModule.join(ssoSessionsPath, file);
            const content = fsModule.readFileSync(filePath, "utf-8");
            const sessionData = JSON.parse(content);
            
            // Check if this is a valid SSO session file
            if (sessionData.accessToken && sessionData.expiresAt) {
              const expiresAt = new Date(sessionData.expiresAt);
              if (expiresAt > new Date()) {
                // Session is still valid
                const profileName = pathModule.basename(file, ".json");
                
                configs.push({
                  id: `aws-sso-${profileName}`,
                  protocol: "anthropic",
                  endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
                  model: "anthropic.claude-3-5-sonnet-20241022-v1:0",
                  maxOutputTokens: 4096,
                  contextTokens: 200000
                  // SSO sessions are handled by the AWS SDK, no explicit credential needed
                });
              }
            }
          } catch (error) {
            // Ignore invalid session files
            continue;
          }
        }
      }
    } catch (error) {
      // Ignore SSO session reading errors
      console.debug(`Failed to read AWS SSO sessions: ${error instanceof Error ? error.message : String(error)}`);
    }
    
    return configs;
  }

  private parseProfiles(content: string): string[] {
    const profiles: string[] = [];
    const lines = content.split("\n");
    
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (trimmedLine.startsWith("[") && trimmedLine.endsWith("]")) {
        const profileName = trimmedLine.slice(1, -1).replace("profile ", "");
        if (profileName && !profiles.includes(profileName)) {
          profiles.push(profileName);
        }
      }
    }
    
    // Always include default profile
    if (!profiles.includes("default")) {
      profiles.unshift("default");
    }
    
    return profiles;
  }

  private getRegionForProfile(configContent: string, profileName: string): string | undefined {
    const lines = configContent.split("\n");
    let inProfileSection = false;
    let defaultRegion: string | undefined;
    
    for (const line of lines) {
      const trimmedLine = line.trim();
      
      // Check for section headers
      if (trimmedLine.startsWith("[") && trimmedLine.endsWith("]")) {
        const sectionName = trimmedLine.slice(1, -1);
        inProfileSection = sectionName === `profile ${profileName}` || 
                          (profileName === "default" && sectionName === "default");
        continue;
      }
      
      // Look for region setting in the correct section
      if (inProfileSection && trimmedLine.startsWith("region")) {
        const parts = trimmedLine.split("=");
        if (parts.length >= 2) {
          return parts[1].trim();
        }
      }
      
      // Capture default region if we haven't found the profile-specific one yet
      if (trimmedLine.startsWith("region") && !defaultRegion) {
        const parts = trimmedLine.split("=");
        if (parts.length >= 2) {
          defaultRegion = parts[1].trim();
        }
      }
    }
    
    return defaultRegion;
  }
}

/**
 * Detector for environment variables
 */
export class EnvironmentDetector implements ProviderDetector {
  name = "Environment";

  isSupported(): boolean {
    // Always supported as it just reads environment variables
    return true;
  }

  async detect(): Promise<ProviderConfig[]> {
    const configs: ProviderConfig[] = [];
    
    try {
      // Detect OpenAI-like providers
      if (process.env.OPENAI_API_KEY) {
        configs.push({
          id: "openai-env",
          protocol: "openai-chat",
          endpoint: "https://api.openai.com/v1",
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          credential: "OPENAI_API_KEY",
          maxOutputTokens: 4096,
          contextTokens: 128000
        });
      }
      
      // Detect Anthropic providers
      if (process.env.ANTHROPIC_API_KEY) {
        configs.push({
          id: "anthropic-env",
          protocol: "anthropic",
          endpoint: "https://api.anthropic.com/v1",
          model: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-20241022",
          credential: "ANTHROPIC_API_KEY",
          maxOutputTokens: 4096,
          contextTokens: 200000
        });
      }
      
      // Detect Google Gemini providers
      if (process.env.GOOGLE_AI_KEY || process.env.GEMINI_API_KEY) {
        configs.push({
          id: "gemini-env",
          protocol: "gemini",
          endpoint: "https://generativelanguage.googleapis.com/v1beta",
          model: process.env.GEMINI_MODEL || "gemini-1.5-pro",
          credential: process.env.GOOGLE_AI_KEY ? "GOOGLE_AI_KEY" : "GEMINI_API_KEY",
          maxOutputTokens: 8192,
          contextTokens: 2000000
        });
      }
      
      // Detect Ollama providers
      if (await this.isOllamaRunning()) {
        configs.push({
          id: "ollama-local",
          protocol: "ollama",
          endpoint: process.env.OLLAMA_HOST || "http://localhost:11434",
          model: process.env.OLLAMA_MODEL || "llama3.1",
          maxOutputTokens: 2048,
          contextTokens: 8192
        });
      }
    } catch (error) {
      console.debug(`Environment detection failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    
    return configs;
  }

  private async isOllamaRunning(): Promise<boolean> {
    try {
      // Dynamically import fetch if available
      let fetchImpl: typeof fetch;
      try {
        fetchImpl = (await import("node-fetch")).default;
      } catch {
        // If node-fetch is not available, try using global fetch
        fetchImpl = typeof fetch !== "undefined" ? fetch : undefined;
      }
      
      // If we still don't have fetch, return false
      if (!fetchImpl) {
        return false;
      }
      
      // Attempt to make a simple fetch to Ollama endpoint
      const endpoint = process.env.OLLAMA_HOST || "http://localhost:11434";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000); // 2 second timeout
      
      try {
        const response = await fetchImpl(`${endpoint}/api/tags`, { 
          method: "GET",
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        return response.ok;
      } catch (error) {
        clearTimeout(timeoutId);
        return false;
      }
    } catch {
      return false;
    }
  }
}

/**
 * Universal provider detection system
 */
export class UniversalDetector {
  private detectors: ProviderDetector[] = [];
  
  constructor() {
    // Register all supported detectors
    this.registerDetector(new AWSDetector());
    this.registerDetector(new EnvironmentDetector());
  }
  
  /**
   * Register a new provider detector
   */
  registerDetector(detector: ProviderDetector): void {
    if (detector.isSupported()) {
      this.detectors.push(detector);
    }
  }
  
  /**
   * Automatically detect all available providers
   */
  async detectAll(): Promise<ProviderConfig[]> {
    const allConfigs: ProviderConfig[] = [];
    
    for (const detector of this.detectors) {
      try {
        const configs = await detector.detect();
        allConfigs.push(...configs);
      } catch (error) {
        console.debug(`Detection failed for ${detector.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    
    return allConfigs;
  }
  
  /**
   * Convert a ProviderConfig to a ProviderProfile
   */
  convertToProfile(config: ProviderConfig): ProviderProfile {
    return {
      id: config.id,
      protocol: config.protocol,
      endpoint: config.endpoint,
      model: config.model,
      credential: config.credential,
      authentication: config.authentication,
      maxOutputTokens: config.maxOutputTokens,
      contextTokens: config.contextTokens,
      capabilities: {}
    };
  }
}

// Export a default instance for easy use
export const universalDetector = new UniversalDetector();