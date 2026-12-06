#!/usr/bin/env bun
/**
 * Comprehensive authentication methods test
 * Tests all supported authentication types in the SCode connection system
 */

import { 
  validateProfile,
  type ProviderProfile,
  type Auth0Authentication,
  type AuthenticationMethod
} from "./packages/providers/src/index.ts";

async function runAuthMethodsTest() {
  console.log("🔐 Starting Comprehensive Authentication Methods Test");
  console.log("====================================================");
  
  try {
    // Test 1: API Key Authentication
    console.log("\n1️⃣  Testing API Key Authentication");
    console.log("   -----------------------------");
    
    const apiKeyProfile: ProviderProfile = {
      id: "api-key-test",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      maxOutputTokens: 4096,
      credential: "TEST_API_KEY",
      authentication: {
        type: "api-key",
        header: "Authorization",
        value: "Bearer sk-test-key-12345"
      }
    };
    
    try {
      const validated = validateProfile(apiKeyProfile);
      console.log("   ✅ API Key authentication validated successfully");
      console.log(`      Header: ${(validated.authentication as AuthenticationMethod & { header: string }).header}`);
      console.log(`      Type: ${validated.authentication?.type}`);
    } catch (error) {
      console.log("   ❌ API Key authentication validation failed:", error);
      return false;
    }
    
    // Test 2: Auth0 Authentication
    console.log("\n2️⃣  Testing Auth0 Authentication");
    console.log("   ---------------------------");
    
    const auth0Profile: ProviderProfile = {
      id: "auth0-test",
      protocol: "openai-chat",
      endpoint: "https://api.example.com/v1",
      model: "test-model",
      maxOutputTokens: 4096,
      credential: "SCODE_AUTH0_test123",
      credentialRevision: "rev-auth0-456",
      authentication: {
        type: "auth0",
        domain: "test.auth0.com",
        clientId: "test-client-id",
        audience: "https://api.example.com",
        scope: "read:models"
      } as Auth0Authentication
    };
    
    try {
      const validated = validateProfile(auth0Profile);
      console.log("   ✅ Auth0 authentication validated successfully");
      if (validated.authentication?.type === "auth0") {
        console.log(`      Domain: ${(validated.authentication as Auth0Authentication).domain}`);
        console.log(`      Client ID: ${(validated.authentication as Auth0Authentication).clientId}`);
        console.log(`      Audience: ${(validated.authentication as Auth0Authentication).audience}`);
      }
    } catch (error) {
      console.log("   ❌ Auth0 authentication validation failed:", error);
      return false;
    }
    
    // Test 3: AWS SigV4 Authentication
    console.log("\n3️⃣  Testing AWS SigV4 Authentication");
    console.log("   -------------------------------");
    
    const awsProfile: ProviderProfile = {
      id: "aws-sigv4-test",
      protocol: "anthropic",
      endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
      model: "anthropic.claude-3-5-sonnet-20241022-v1:0",
      maxOutputTokens: 4096,
      authentication: {
        type: "sigv4",
        profile: "default",
        region: "us-east-1",
        service: "bedrock"
      }
    };
    
    try {
      const validated = validateProfile(awsProfile);
      console.log("   ✅ AWS SigV4 authentication validated successfully");
      if (validated.authentication?.type === "sigv4") {
        console.log(`      Profile: ${(validated.authentication as { profile: string }).profile}`);
        console.log(`      Region: ${(validated.authentication as { region: string }).region}`);
        console.log(`      Service: ${(validated.authentication as { service: string }).service}`);
      }
    } catch (error) {
      console.log("   ❌ AWS SigV4 authentication validation failed:", error);
      return false;
    }
    
    // Test 4: OAuth2 Authentication
    console.log("\n4️⃣  Testing OAuth2 Authentication");
    console.log("   ----------------------------");
    
    const oauth2Profile: ProviderProfile = {
      id: "oauth2-test",
      protocol: "openai-chat",
      endpoint: "https://api.oauth2-provider.com/v1",
      model: "oauth2-model",
      maxOutputTokens: 4096,
      credential: "SCODE_OAUTH2_test789",
      authentication: {
        type: "oauth2",
        clientId: "oauth2-client-id",
        tokenUrl: "https://api.oauth2-provider.com/oauth2/token",
        audience: "https://api.oauth2-provider.com",
        scope: "read:models write:models"
      }
    };
    
    try {
      const validated = validateProfile(oauth2Profile);
      console.log("   ✅ OAuth2 authentication validated successfully");
      if (validated.authentication?.type === "oauth2") {
        console.log(`      Client ID: ${(validated.authentication as { clientId: string }).clientId}`);
        console.log(`      Token URL: ${(validated.authentication as { tokenUrl: string }).tokenUrl}`);
        console.log(`      Scope: ${(validated.authentication as { scope?: string }).scope}`);
      }
    } catch (error) {
      console.log("   ❌ OAuth2 authentication validation failed:", error);
      return false;
    }
    
    // Test 5: AWS Authentication (generic)
    console.log("\n5️⃣  Testing Generic AWS Authentication");
    console.log("   --------------------------------");
    
    const genericAwsProfile: ProviderProfile = {
      id: "generic-aws-test",
      protocol: "anthropic",
      endpoint: "https://bedrock-runtime.us-west-2.amazonaws.com",
      model: "anthropic.claude-3-haiku-20240307-v1:0",
      maxOutputTokens: 4096,
      authentication: {
        type: "aws",
        profile: "work",
        region: "us-west-2",
        service: "bedrock"
      }
    };
    
    try {
      const validated = validateProfile(genericAwsProfile);
      console.log("   ✅ Generic AWS authentication validated successfully");
      if (validated.authentication?.type === "aws") {
        console.log(`      Profile: ${(validated.authentication as { profile?: string }).profile}`);
        console.log(`      Region: ${(validated.authentication as { region?: string }).region}`);
        console.log(`      Service: ${(validated.authentication as { service?: string }).service}`);
      }
    } catch (error) {
      console.log("   ❌ Generic AWS authentication validation failed:", error);
      return false;
    }
    
    // Test 6: No Authentication (public endpoints)
    console.log("\n6️⃣  Testing No Authentication");
    console.log("   ------------------------");
    
    const noAuthProfile: ProviderProfile = {
      id: "no-auth-test",
      protocol: "ollama",
      endpoint: "http://localhost:11434",
      model: "llama3.1",
      maxOutputTokens: 2048
      // No authentication field - this is valid for public/local endpoints
    };
    
    try {
      const validated = validateProfile(noAuthProfile);
      console.log("   ✅ No authentication validated successfully");
      console.log(`      Protocol: ${validated.protocol}`);
      console.log(`      Endpoint: ${validated.endpoint}`);
    } catch (error) {
      console.log("   ❌ No authentication validation failed:", error);
      return false;
    }
    
    console.log("\n🎉 All authentication methods validated successfully!");
    console.log("\n✅ Comprehensive authentication test completed successfully!");
    return true;
    
  } catch (error) {
    console.error("\n💥 Authentication test failed with error:", error);
    return false;
  }
}

// Run the test
if (import.meta.main) {
  runAuthMethodsTest().then(success => {
    if (success) {
      console.log("\n✅ All authentication method tests passed!");
      process.exit(0);
    } else {
      console.log("\n❌ Authentication method tests failed!");
      process.exit(1);
    }
  }).catch(error => {
    console.error("Unhandled error:", error);
    process.exit(1);
  });
}
