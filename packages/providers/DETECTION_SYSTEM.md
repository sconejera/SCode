## Provider Detection System Implementation

This document summarizes the implementation of the automatic provider detection system for SCode.

### Overview

The provider detection system automatically discovers and configures AI model providers based on existing system configurations. It supports multiple detection mechanisms:

1. **Environment Variables** - Detects providers configured via environment variables
2. **AWS Configuration Files** - Detects AWS credentials and profiles from ~/.aws/ directory
3. **AWS SSO Sessions** - Detects active AWS SSO sessions

### Components

#### Interfaces

- `ProviderConfig`: Represents a detected provider configuration with all necessary details
- `ProviderDetector`: Interface for all provider detection mechanisms

#### Classes

- `AWSDetector`: Detects AWS credentials from environment variables, credentials files, and SSO sessions
- `EnvironmentDetector`: Detects providers configured via environment variables
- `UniversalDetector`: Central coordinator that manages all detectors and provides unified access

### Features

1. **Cross-platform Compatibility**: Works on Windows, Linux, WSL, and macOS
2. **Robust Error Handling**: Gracefully handles missing files, invalid configurations, and permission issues
3. **No Hardcoded Paths**: Uses OS-standard paths for configuration files
4. **Extensible Design**: Easy to add new detection mechanisms
5. **Automatic Conversion**: Converts detected configurations to ProviderProfile objects ready for use

### Detected Providers

The system currently detects:

- **OpenAI** - From `OPENAI_API_KEY` environment variable
- **Anthropic** - From `ANTHROPIC_API_KEY` environment variable
- **Google Gemini** - From `GOOGLE_AI_KEY` or `GEMINI_API_KEY` environment variables
- **Azure OpenAI** - From `AZURE_OPENAI_API_KEY` and `AZURE_OPENAI_ENDPOINT` environment variables
- **AWS Bedrock** - From AWS credentials files, environment variables, and SSO sessions

### Usage

```typescript
import { universalDetector } from "./providers/detectors";

// Detect all available providers
const configs = await universalDetector.detectAll();

// Convert to profiles ready for use
const profiles = await universalDetector.detectAndConvert();
```

### Design Principles

1. **Non-intrusive**: Only reads existing configurations, never modifies them
2. **Secure**: Never stores or logs actual credentials
3. **Efficient**: Minimal overhead, quick detection
4. **Resilient**: Continues working even if some detection mechanisms fail