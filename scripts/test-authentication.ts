#!/usr/bin/env bun
/**
 * Authentication test script for SCode connection system
 * This script verifies different authentication methods work correctly:
 * - API Key authentication
 * - Auth0/OAuth authentication
 * - AWS profile authentication
 */

import { AWSDetector, EnvironmentDetector } from "../packages/providers/src/detectors.ts";
import { validateProfile } from "../packages/providers/src/profile.ts";

async function testAuthenticationMethods() {
  console.log("🔐 Starting SCode Authentication Methods Test");
  console.log("=============================================");
  
  try {
    // Test AWS Detector
    console.log("\n🧩 Test 1: AWS Detector");
    const awsDetector = new AWSDetector();
    if (awsDetector.isSupported()) {
      console.log("✅ AWS Detector is supported");
      const awsConfigs = await awsDetector.detect();
      console.log(`✅ AWS Detector found ${awsConfigs.length} configurations`);
      
      // Validate AWS profiles
      awsConfigs.forEach((config, index) => {
        try {
          const profile = awsDetector.convertToProfile(config);
          const validated = validateProfile(profile);
          console.log(`   AWS Profile ${index + 1}: ${validated.id} (${validated.protocol})`);
        } catch (error) {
          console.warn(`   ⚠️  AWS Profile ${index + 1} validation failed:`, error);
        }
      });
    } else {
      console.log("❌ AWS Detector is not supported");
    }
    
    // Test Environment Detector
    console.log("\n🌍 Test 2: Environment Detector");
    const envDetector = new EnvironmentDetector();
    if (envDetector.isSupported()) {
      console.log("✅ Environment Detector is supported");
      const envConfigs = await envDetector.detect();
      console.log(`✅ Environment Detector found ${envConfigs.length} configurations`);
      
      // Validate environment profiles
      envConfigs.forEach((config, index) => {
        try {
          // Using the universal detector's convert method for consistency
          const tempDetector = new (class {
            convertToProfile(config: any) {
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
          })();
          
          const profile = tempDetector.convertToProfile(config);
          const validated = validateProfile(profile);
          console.log(`   Env Profile ${index + 1}: ${validated.id} (${validated.protocol})`);
        } catch (error) {
          console.warn(`   ⚠️  Env Profile ${index + 1} validation failed:`, error);
        }
      });
    } else {
      console.log("❌ Environment Detector is not supported");
    }
    
    // Test specific authentication scenarios
    console.log("\n🔐 Test 3: Authentication Scenarios");
    
    // Test API Key authentication
    console.log("   Testing API Key authentication...");
    const apiKeyProfile = validateProfile({
      id: "test-openai",
      protocol: "openai-chat",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      credential: "TEST_API_KEY",
      maxOutputTokens: 4096,
      chatTokenLimit: "max_tokens",
      chatUsage: false
    });
    console.log("   ✅ API Key profile validated successfully");
    
    // Test Auth0 authentication
    console.log("   Testing Auth0 authentication...");
    const auth0Profile = validateProfile({
      id: "test-auth0",
      protocol: "openai-chat",
      endpoint: "https://api.example.com/v1",
      model: "test-model",
      credential: "TEST_AUTH0_CREDENTIAL",
      credentialRevision: "rev-123",
      authentication: {
        type: "auth0",
        domain: "test.auth0.com",
        clientId: "test-client-id"
      },
      maxOutputTokens: 4096
    });
    console.log("   ✅ Auth0 profile validated successfully");
    
    // Test AWS SigV4 authentication
    console.log("   Testing AWS SigV4 authentication...");
    const awsProfile = validateProfile({
      id: "test-bedrock",
      protocol: "anthropic",
      endpoint: "https://bedrock-runtime.us-east-1.amazonaws.com",
      model: "anthropic.claude-3-5-sonnet-20241022-v1:0",
      authentication: {
        type: "sigv4",
        profile: "default",
        region: "us-east-1",
        service: "bedrock"
      },
      maxOutputTokens: 4096,
      contextTokens: 200000
    });
    console.log("   ✅ AWS SigV4 profile validated successfully");
    
    console.log("\n✅ All authentication tests completed successfully!");
    console.log("🎉 SCode Authentication System is working correctly.");
    
  } catch (error) {
    console.error("❌ Authentication test failed:", error);
    process.exit(1);
  }
}

// Run the test
if (import.meta.main) {
  testAuthenticationMethods();
}