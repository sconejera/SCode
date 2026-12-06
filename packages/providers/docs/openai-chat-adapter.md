# Adaptador OpenAI Chat para SCode CLI

Este adaptador permite conectar SCode CLI con cualquier proveedor compatible con el protocolo OpenAI Chat, incluyendo OpenAI, Azure OpenAI, y otros servicios compatibles.

## Características

- Soporte completo para llamadas a herramientas (tool calling)
- Manejo de credenciales seguro
- Streaming de respuestas en tiempo real
- Soporte para adjuntos (imágenes, audio, documentos)
- Métricas de uso (tokens de entrada y salida)

## Configuración

Para usar este adaptador, crea un perfil con las siguientes propiedades:

```json
{
  "id": "mi-proveedor-openai",
  "protocol": "openai-chat",
  "endpoint": "https://api.openai.com/v1",
  "model": "gpt-4",
  "credential": "OPENAI_API_KEY",
  "maxOutputTokens": 1000,
  "contextTokens": 128000,
  "chatTokenLimit": "max_completion_tokens",
  "chatUsage": true,
  "inputUsdPerMillion": 10.0,
  "outputUsdPerMillion": 30.0
}
```

### Campos requeridos:
- `id`: Identificador único del perfil
- `protocol`: Debe ser "openai-chat"
- `endpoint`: URL base del proveedor
- `model`: Nombre del modelo a usar
- `maxOutputTokens`: Límite máximo de tokens de salida

### Campos opcionales:
- `credential`: Variable de entorno que contiene la API key
- `contextTokens`: Tamaño máximo del contexto del modelo
- `chatTokenLimit`: Campo para límite de tokens ("max_tokens" o "max_completion_tokens")
- `chatUsage`: Incluir métricas de uso en la respuesta
- `inputUsdPerMillion`: Costo por millón de tokens de entrada
- `outputUsdPerMillion`: Costo por millón de tokens de salida

## Uso

Una vez configurado el perfil, puedes usarlo en tu aplicación SCode CLI para enviar mensajes y recibir respuestas del modelo.

### Ejemplo de uso básico:

```typescript
import { createAdapter } from "@scode/providers";

const profile = {
  id: "openai-test",
  protocol: "openai-chat",
  endpoint: "https://api.openai.com/v1",
  model: "gpt-4",
  credential: "OPENAI_API_KEY",
  maxOutputTokens: 1000
};

const adapter = createAdapter(profile, process.env.OPENAI_API_KEY);

// Enviar un mensaje simple
const messages = [{ role: "user", text: "Hola, ¿cómo estás?" }];
const tools = [];

for await (const event of adapter.stream(messages, tools, AbortSignal.timeout(30000))) {
  if (event.type === "text") {
    console.log(event.text);
  }
}
```

### Ejemplo con llamadas a herramientas:

```typescript
const tools = [{
  name: "calculadora",
  description: "Realiza operaciones matemáticas simples",
  schema: {
    type: "object",
    properties: {
      operation: { type: "string" },
      a: { type: "number" },
      b: { type: "number" }
    }
  }
}];

const messages = [
  { role: "user", text: "¿Cuánto es 2+2?" }
];

for await (const event of adapter.stream(messages, tools, AbortSignal.timeout(30000))) {
  if (event.type === "call") {
    // Manejar la llamada a la herramienta
    console.log("Llamada a herramienta:", event.call);
  } else if (event.type === "text") {
    console.log(event.text);
  }
}
```

## Soporte de adjuntos

El adaptador también soporta el envío de adjuntos como imágenes, audio y documentos:

```typescript
const messages = [{
  role: "user",
  text: "Describe esta imagen",
  attachments: [{
    mimeType: "image/jpeg",
    data: "base64-encoded-image-data",
    name: "imagen.jpg"
  }]
}];
```

Tipos de adjuntos soportados:
- Imágenes: image/jpeg, image/png, image/webp, image/gif
- Audio: audio/mpeg, audio/wav
- Documentos: application/pdf

## Manejo de errores

El adaptador lanza excepciones `ProviderError` para diferentes tipos de errores:

- `profile`: Configuración del perfil inválida
- `access`: Problemas de autenticación o permisos
- `rate`: Límites de tasa alcanzados
- `remote`: Errores del proveedor remoto
- `network`: Problemas de red
- `protocol`: Violaciones del protocolo
- `unsupported`: Funcionalidad no soportada