import { describe, it, expect } from "bun:test";
import { validateProfile, validateProviderConfig, createProfileFromConfig, ProviderProfile, ProviderConfig } from "../profile";

describe("profile", () => {
  describe("validateProfile", () => {
    it("should validate a basic profile", () => {
      const input = {
        id: "test-profile",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-3.5-turbo",
        maxOutputTokens: 4096,
      };
      
      const profile = validateProfile(input);
      expect(profile.id).toBe("test-profile");
      expect(profile.protocol).toBe("openai-chat");
      expect(profile.model).toBe("gpt-3.5-turbo");
    });
    
    it("should validate a profile with OAuth authentication", () => {
      const input = {
        id: "test-oauth-profile",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-3.5-turbo",
        maxOutputTokens: 4096,
        authentication: {
          type: "oauth",
          clientId: "test-client-id",
          clientSecret: "test-client-secret",
          tokenUrl: "https://auth.example.com/oauth/token",
          scopes: ["read", "write"]
        }
      };
      
      const profile = validateProfile(input);
      expect(profile.authentication?.type).toBe("oauth");
      if (profile.authentication?.type === "oauth") {
        expect(profile.authentication.clientId).toBe("test-client-id");
        expect(profile.authentication.clientSecret).toBe("test-client-secret");
        expect(profile.authentication.tokenUrl).toBe("https://auth.example.com/oauth/token");
        expect(profile.authentication.scopes).toEqual(["read", "write"]);
      }
    });
    
    it("should validate a profile with AWS profile authentication", () => {
      const input = {
        id: "test-aws-profile",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-3.5-turbo",
        maxOutputTokens: 4096,
        authentication: {
          type: "aws-profile",
          profile: "default",
          region: "us-east-1"
        }
      };
      
      const profile = validateProfile(input);
      expect(profile.authentication?.type).toBe("aws-profile");
      if (profile.authentication?.type === "aws-profile") {
        expect(profile.authentication.profile).toBe("default");
        expect(profile.authentication.region).toBe("us-east-1");
      }
    });
    
    it("should validate a profile with API key authentication", () => {
      const input = {
        id: "test-apikey-profile",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        model: "gpt-3.5-turbo",
        maxOutputTokens: 4096,
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-test-key"
        }
      };
      
      const profile = validateProfile(input);
      expect(profile.authentication?.type).toBe("api-key");
      if (profile.authentication?.type === "api-key") {
        expect(profile.authentication.header).toBe("Authorization");
        expect(profile.authentication.value).toBe("Bearer sk-test-key");
      }
    });
  });
  
  describe("validateProviderConfig", () => {
    it("should validate a basic provider config", () => {
      const input = {
        id: "test-provider",
        name: "Test Provider",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-test-key"
        }
      };
      
      const config = validateProviderConfig(input);
      expect(config.id).toBe("test-provider");
      expect(config.name).toBe("Test Provider");
      expect(config.protocol).toBe("openai-chat");
    });
  });
  
  describe("createProfileFromConfig", () => {
    it("should create a profile from a provider config", () => {
      const config: ProviderConfig = {
        id: "openai-provider",
        name: "OpenAI Provider",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-test-key"
        }
      };
      
      const profile = createProfileFromConfig(config, "gpt-4-turbo", {
        maxOutputTokens: 4096,
        contextTokens: 128000
      });
      
      expect(profile.id).toBe("openai-provider:gpt-4-turbo");
      expect(profile.protocol).toBe("openai-chat");
      expect(profile.model).toBe("gpt-4-turbo");
      expect(profile.providerId).toBe("openai-provider");
      expect(profile.maxOutputTokens).toBe(4096);
      expect(profile.contextTokens).toBe(128000);
    });
  });
});