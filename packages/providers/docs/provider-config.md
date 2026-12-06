# Provider Configuration and Profiles

## Overview

This document explains the updated provider configuration and profile system in SCode, which allows for a separation between provider accounts and specific model profiles.

## Concepts

### ProviderConnection

`ProviderConnection` represents a provider account configuration, which can be used to create multiple model profiles. It includes:

- `id`: Unique identifier for the provider configuration
- `name`: Human-readable name for the provider
- `protocol`: Communication protocol (e.g., "openai-chat", "anthropic")
- `endpoint`: Base URL for the provider's API
- `authentication`: Authentication method details
- `credential`: Environment variable reference for credentials (optional)
- `credentialRevision`: Revision identifier for credential changes (optional)
- `metadata`: Additional metadata about the provider (optional)
- `autoDetected`: Whether this configuration was auto-detected (optional)
- `lastValidated`: Timestamp of last validation (optional)

### ProviderProfile

`ProviderProfile` represents a specific model session from a provider. This maintains backward compatibility with existing profiles while enabling the new provider-model separation.

- `id`: Unique identifier for the profile (typically `connectionId:modelName`)
- `protocol`: Communication protocol
- `endpoint`: API endpoint URL
- `model`: Specific model name
- `credential`: Environment variable reference for credentials (optional)
- `authentication`: Authentication method details (inherited from connection)
- `credentialRevision`: Revision identifier for credential changes (optional)
- `maxOutputTokens`: Maximum number of output tokens
- `contextTokens`: Total context window size (optional)
- `providerId`: Reference to the parent provider connection (optional)
- `autoDetection`: Metadata about automatic detection (optional)

## Authentication Methods

The system supports several authentication methods:

1. **SigV4**: AWS Signature Version 4 signing
2. **Auth0**: Auth0 authentication
3. **OAuth2**: Standard OAuth 2.0 authentication
4. **AWS**: General AWS authentication
5. **API Key**: Simple API key authentication

## Usage

To create a model profile from a provider connection:

```typescript
const connection = validateConnection(connectionInput);
const profile = createProfileFromConnection(connection, "gpt-4-turbo", {
  maxOutputTokens: 4096,
  contextTokens: 128000
});
```

This approach allows users to configure a single provider account and then easily create multiple profiles for different models from that provider.