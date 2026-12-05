import type { JsonObject, ModelAdapter, ModelMessage, ToolSpec } from "../../core/src/contracts.ts";
import { ProviderError, record, type ProviderProfile } from "./profile.ts";

// Import AWS SDK v3 Bedrock Runtime client
import {
  BedrockRuntimeClient,
  ConverseStreamCommand
} from "@aws-sdk/client-bedrock-runtime";
import { fromEnv } from "@aws-sdk/credential-providers";

// Import additional AWS SDK modules for model listing
import { BedrockClient, ListFoundationModelsCommand } from "@aws-sdk/client-bedrock";

type BedrockMessageContent = 
  | { text: string }
  | { image: { format: "png" | "jpeg" | "gif" | "webp"; source: { bytes: Uint8Array } } }
  | { toolUse: { toolUseId: string; name: string; input: JsonObject } }
  | { toolResult: { toolUseId: string; content: Array<{ json: JsonObject }>; status: "success" | "error" } };

type BedrockMessage = {
  role: "user" | "assistant";
  content: BedrockMessageContent[];
};

function base64ToArrayBuffer(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function render(messages: readonly ModelMessage[]): {
  system?: string[];
  messages: BedrockMessage[];
} {
  const system: string[] = [];
  const turns: BedrockMessage[] = [];

  function add(role: "user" | "assistant", content: BedrockMessage["content"]) {
    if (!content.length) return;
    const previous = turns.length > 0 ? turns[turns.length - 1] : undefined;
    if (previous?.role === role) {
      previous.content.push(...content);
    } else {
      turns.push({ role, content });
    }
  }

  for (const message of messages) {
    if (message.role === "system") {
      system.push(message.text);
    } else if (message.role === "tool") {
      // Tool results are added to the next user message in Bedrock
      const content: BedrockMessageContent[] = [{
        toolResult: {
          toolUseId: message.callId,
          content: [{
            json: {
              ok: message.result.ok,
              output: message.result.output
            } as JsonObject
          }],
          status: message.result.ok ? "success" : "error"
        }
      }];
      add("user", content);
    } else if (message.role === "assistant") {
      const content: BedrockMessageContent[] = [];
      
      // Handle text content
      if (message.text) {
        content.push({ text: message.text });
      }
      
      // Handle tool calls
      if (message.calls) {
        for (const call of message.calls) {
          content.push({
            toolUse: {
              toolUseId: call.id,
              name: call.name,
              input: call.args
            }
          });
        }
      }
      
      if (content.length) {
        add("assistant", content);
      }
    } else {
      // User messages
      const content: BedrockMessageContent[] = [];
      
      // Handle text content
      if (message.text) {
        content.push({ text: message.text });
      }
      
      // Handle attachments (images)
      if (message.attachments?.length) {
        for (const attachment of message.attachments) {
          // Only handle image attachments for now
          if (attachment.mimeType.startsWith("image/")) {
            // Determine image format
            let format: "png" | "jpeg" | "gif" | "webp" = "png";
            if (attachment.mimeType === "image/jpeg") {
              format = "jpeg";
            } else if (attachment.mimeType === "image/gif") {
              format = "gif";
            } else if (attachment.mimeType === "image/webp") {
              format = "webp";
            }
            
            // Convert base64 to Uint8Array
            try {
              const imageBytes = base64ToArrayBuffer(attachment.data);
              
              content.push({
                image: {
                  format,
                  source: {
                    bytes: imageBytes
                  }
                }
              });
            } catch (e) {
              // If we can't process the image, ignore it
              console.warn("Failed to process image attachment:", e);
            }
          }
        }
      }
      
      if (content.length) {
        add("user", content);
      }
    }
  }

  return { system: system.length ? system : undefined, messages: turns };
}

function prepareTools(tools: readonly ToolSpec[]) {
  if (!tools.length) return undefined;
  
  return {
    toolChoice: { auto: {} },
    tools: tools.map(({ name, description, schema }) => ({
      toolSpec: {
        name,
        description,
        inputSchema: {
          json: schema
        }
      }
    }))
  };
}

// Helper function to extract AWS credentials from various sources
function getCredentialsConfig(profile: ProviderProfile, secret: string | undefined) {
  // Create AWS credentials config
  const credentialsConfig: any = {};
  
  // Handle credentials with priority:
  // 1. Explicit secret (JSON or colon-separated)
  // 2. Profile credential reference
  // 3. Environment variables
  // 4. Default credential chain
  
  if (secret) {
    try {
      // Try parsing secret as JSON first (new format)
      const creds = JSON.parse(secret);
      credentialsConfig.credentials = {
        accessKeyId: creds.accessKeyId,
        secretAccessKey: creds.secretAccessKey,
        ...(creds.sessionToken ? { sessionToken: creds.sessionToken } : {})
      };
    } catch {
      // If not JSON, try colon-separated format (legacy)
      const parts = secret.split(":");
      if (parts.length >= 2) {
        credentialsConfig.credentials = {
          accessKeyId: parts[0],
          secretAccessKey: parts[1],
          ...(parts[2] ? { sessionToken: parts[2] } : {})
        };
      } else {
        // If secret is not in expected format, fall back to default credential chain
        credentialsConfig.credentials = fromEnv();
      }
    }
  } else if (profile.credential) {
    // Try loading credentials from environment variables using the credential reference
    const accessKeyId = process.env[`AWS_ACCESS_KEY_ID_${profile.credential.toUpperCase()}`] || 
                       process.env[`AWS_ACCESS_KEY_ID`] || 
                       process.env[`AWS_ACCESS_KEY`];
                       
    const secretAccessKey = process.env[`AWS_SECRET_ACCESS_KEY_${profile.credential.toUpperCase()}`] || 
                           process.env[`AWS_SECRET_ACCESS_KEY`] || 
                           process.env[`AWS_SECRET_KEY`];
                           
    const sessionToken = process.env[`AWS_SESSION_TOKEN_${profile.credential.toUpperCase()}`] || 
                        process.env[`AWS_SESSION_TOKEN`];

    if (accessKeyId && secretAccessKey) {
      credentialsConfig.credentials = {
        accessKeyId,
        secretAccessKey,
        ...(sessionToken ? { sessionToken } : {})
      };
    } else {
      // Fall back to default credential chain
      credentialsConfig.credentials = fromEnv();
    }
  } else {
    // Use default credential chain
    credentialsConfig.credentials = fromEnv();
  }
  
  return credentialsConfig;
}

export function bedrockAdapter(profile: ProviderProfile, secret: string | undefined): ModelAdapter {
  return {
    async *stream(messages, tools, signal) {
      // Extract region from endpoint URL if provided, otherwise use environment or default
      const regionFromEndpoint = profile.endpoint.includes(".")
        ? profile.endpoint.split(".")[1] // e.g., "bedrock-runtime.us-east-1.amazonaws.com" -> "us-east-1"
        : null;
      
      const region = regionFromEndpoint || 
                     process.env.AWS_REGION || 
                     process.env.AWS_DEFAULT_REGION || 
                     "us-east-1";
      
      // Get credentials configuration
      const credentialsConfig = getCredentialsConfig(profile, secret);
      
      // Initialize AWS Bedrock client with credentials
      const client = new BedrockRuntimeClient({
        region,
        ...credentialsConfig
      });

      try {
        // Prepare messages and tools for Bedrock Converse API
        const { system, messages: bedrockMessages } = render(messages);
        const toolConfig = prepareTools(tools);
        
        // Use ConverseStream for streaming
        const command = new ConverseStreamCommand({
          modelId: profile.model,
          messages: bedrockMessages,
          ...(system?.length ? { system: [{ text: system.join("\n\n") }] } : {}),
          ...(toolConfig ? { toolConfig } : {}),
          inferenceConfig: {
            maxTokens: profile.maxOutputTokens
          }
        });
        
        const response = await client.send(command, { abortSignal: signal });
        
        if (!response.stream) {
          throw new ProviderError("Respuesta de Bedrock sin stream.", "protocol");
        }
        
        let accumulatedText = "";
        let toolUses: Array<{ toolUseId: string; name: string; input: JsonObject }> = [];
        let inputTokens: number | undefined;
        let outputTokens: number | undefined;
        
        // Process the stream
        for await (const chunk of response.stream) {
          // Type guards for different chunk types
          if ("contentBlockStart" in chunk && chunk.contentBlockStart) {
            // Handle content block start
          } else if ("contentBlockDelta" in chunk && chunk.contentBlockDelta) {
            // Handle content block delta
            const delta = chunk.contentBlockDelta;
            if (delta.delta?.text) {
              accumulatedText += delta.delta.text;
              yield { type: "text", text: delta.delta.text };
            }
          } else if ("contentBlockStop" in chunk && chunk.contentBlockStop) {
            // Handle content block stop
          } else if ("messageStop" in chunk && chunk.messageStop) {
            // Handle message stop - this is where we get the final status
            const stopReason = chunk.messageStop.stopReason;
            
            // Report usage if available
            if (inputTokens !== undefined || outputTokens !== undefined) {
              yield { 
                type: "usage", 
                input: inputTokens || 0, 
                output: outputTokens || 0 
              };
            }
            
            // Finalize based on stop reason
            if (stopReason === "tool_use") {
              // If tools were called, yield them
              for (const toolUse of toolUses) {
                yield {
                  type: "call",
                  call: {
                    id: toolUse.toolUseId,
                    name: toolUse.name,
                    args: toolUse.input
                  }
                };
              }
              
              yield { type: "end", reason: "tools" };
              return;
            } else if (stopReason === "max_tokens") {
              yield { type: "end", reason: "limit" };
              return;
            } else {
              yield { type: "end", reason: "stop" };
              return;
            }
          } else if ("metadata" in chunk && chunk.metadata) {
            // Handle metadata (contains usage information)
            const metadata = chunk.metadata;
            if (metadata.usage) {
              inputTokens = metadata.usage.inputTokens;
              outputTokens = metadata.usage.outputTokens;
            }
          } else if ("internalServerException" in chunk && chunk.internalServerException) {
            throw new ProviderError(
              chunk.internalServerException.message || "Error interno de AWS Bedrock",
              "remote"
            );
          } else if ("throttlingException" in chunk && chunk.throttlingException) {
            throw new ProviderError(
              "Cuota de AWS Bedrock excedida",
              "rate",
              429
            );
          } else if ("validationException" in chunk && chunk.validationException) {
            throw new ProviderError(
              chunk.validationException.message || "Parámetros inválidos para AWS Bedrock",
              "profile"
            );
          } else if ("serviceUnavailableException" in chunk && chunk.serviceUnavailableException) {
            throw new ProviderError(
              "Servicio de AWS Bedrock no disponible",
              "remote"
            );
          } else if ("modelStreamErrorException" in chunk && chunk.modelStreamErrorException) {
            throw new ProviderError(
              chunk.modelStreamErrorException.message || "Error del modelo en AWS Bedrock",
              "remote"
            );
          }
        }
        
        // If we get here without a proper ending, it's truncated
        yield { type: "end", reason: "stop" };
      } catch (error) {
        signal.throwIfAborted();
        
        if (error instanceof ProviderError) {
          throw error;
        }
        
        // Handle AWS SDK errors
        if (typeof error === "object" && error !== null) {
          const awsError: any = error;
          
          if (awsError.name === "AccessDeniedException") {
            throw new ProviderError(
              "Acceso denegado a AWS Bedrock. Verifique sus credenciales y permisos.",
              "access",
              awsError.$metadata?.httpStatusCode
            );
          } else if (awsError.name === "UnrecognizedClientException") {
            throw new ProviderError(
              "Credenciales de AWS inválidas",
              "access"
            );
          } else if (awsError.name === "ExpiredTokenException") {
            throw new ProviderError(
              "Token de AWS expirado",
              "access"
            );
          } else if (awsError.name === "ResourceNotFoundException") {
            throw new ProviderError(
              "Modelo no encontrado en AWS Bedrock: " + profile.model,
              "unsupported"
            );
          } else if (awsError.name === "TooManyRequestsException" || awsError.name === "ThrottlingException") {
            throw new ProviderError(
              "Demasiadas solicitudes a AWS Bedrock",
              "rate",
              429
            );
          } else if (awsError.name === "ValidationException") {
            throw new ProviderError(
              "Solicitud inválida para AWS Bedrock: " + (awsError.message || ""),
              "profile"
            );
          }
        }
        
        // Generic error handling
        throw new ProviderError(
          error instanceof Error ? error.message : "Error desconocido con AWS Bedrock",
          "remote"
        );
      }
    }
  };
}

// Function to list available Bedrock models
export async function listBedrockModels(profile: ProviderProfile, secret: string | undefined, signal: AbortSignal) {
  try {
    // Extract region from endpoint URL if provided, otherwise use environment or default
    const regionFromEndpoint = profile.endpoint.includes(".")
      ? profile.endpoint.split(".")[1] // e.g., "bedrock.us-east-1.amazonaws.com" -> "us-east-1"
      : null;
    
    const region = regionFromEndpoint || 
                   process.env.AWS_REGION || 
                   process.env.AWS_DEFAULT_REGION || 
                   "us-east-1";
    
    // Get credentials configuration
    const credentialsConfig = getCredentialsConfig(profile, secret);
    
    // Initialize AWS Bedrock client with credentials
    const client = new BedrockClient({
      region,
      ...credentialsConfig
    });
    
    // List foundation models
    const command = new ListFoundationModelsCommand({
      byOutputModality: "TEXT"
    });
    
    const response = await client.send(command, { abortSignal: signal });
    
    if (!response.modelSummaries) {
      return [];
    }
    
    // Filter for models that support converse API and are available
    const models = response.modelSummaries
      .filter(model => model.modelLifecycle?.status === "AVAILABLE")
      .map(model => ({
        id: model.modelId || "",
        label: `${model.providerName || ""} ${model.modelName || model.modelId || ""}`.trim()
      }))
      .filter(model => model.id); // Remove empty IDs
    
    return models;
  } catch (error) {
    signal.throwIfAborted();
    
    // Handle AWS SDK errors
    if (typeof error === "object" && error !== null) {
      const awsError: any = error;
      
      if (awsError.name === "AccessDeniedException") {
        // Return empty array but don't fail completely
        return [];
      } else if (awsError.name === "UnrecognizedClientException") {
        return [];
      }
    }
    
    // Return empty array if we can't list models
    return [];
  }
}