import { describe, it, expect } from "bun:test";
import { validateConnection, validateProfile, createProfileFromConnection, ProviderConnection } from "../profile";

describe("profile", () => {
  describe("validateConnection", () => {
    it("should validate a basic connection", () => {
      const input = {
        id: "test-connection",
        name: "Test Connection",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-test-key"
        }
      };
      
      const connection = validateConnection(input);
      expect(connection.id).toBe("test-connection");
      expect(connection.name).toBe("Test Connection");
      expect(connection.protocol).toBe("openai-chat");
    });
    
    it("should validate a connection with API key authentication", () => {
      const input = {
        id: "test-apikey-connection",
        name: "Test API Key Connection",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-test-key"
        }
      };
      
      const connection = validateConnection(input);
      expect(connection.authentication?.type).toBe("api-key");
      if (connection.authentication?.type === "api-key") {
        expect(connection.authentication.header).toBe("Authorization");
        expect(connection.authentication.value).toBe("Bearer sk-test-key");
      }
    });
  });
  
  describe("createProfileFromConnection", () => {
    it("should create a profile from a provider connection", () => {
      const connection: ProviderConnection = {
        id: "openai-connection",
        name: "OpenAI Connection",
        protocol: "openai-chat",
        endpoint: "https://api.openai.com/v1",
        authentication: {
          type: "api-key",
          header: "Authorization",
          value: "Bearer sk-test-key"
        }
      };
      
      const profile = createProfileFromConnection(connection, "gpt-4-turbo", {
        maxOutputTokens: 4096,
        contextTokens: 128000
      });
      
      expect(profile.id).toBe("openai-connection:gpt-4-turbo");
      expect(profile.protocol).toBe("openai-chat");
      expect(profile.model).toBe("gpt-4-turbo");
      expect(profile.providerId).toBe("openai-connection");
      expect(profile.maxOutputTokens).toBe(4096);
      expect(profile.contextTokens).toBe(128000);
    });
  });
  
  describe("validateProfile", () => {
    it("should validate a basic profile with API key authentication", () => {
      const input = {
        id: "test-profile",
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
      expect(profile.id).toBe("test-profile");
      expect(profile.protocol).toBe("openai-chat");
      expect(profile.model).toBe("gpt-3.5-turbo");
      
      expect(profile.authentication?.type).toBe("api-key");
      if (profile.authentication?.type === "api-key") {
        expect(profile.authentication.header).toBe("Authorization");
        expect(profile.authentication.value).toBe("Bearer sk-test-key");
      }
    });
  });
});