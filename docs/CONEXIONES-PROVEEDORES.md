# Conexiones configurables por el usuario

SCode no asigna cuentas ni modelos por proveedor. El usuario configura ID, protocolo, URL, modelo y autenticación. Los adaptadores de protocolo existentes siguen disponibles. No hay SDK de inferencia de AWS incluido ni llamadas automáticas para iniciar sesión.

## Amazon Bedrock por API key

Configurar un perfil mediante `scode profile set <archivo.json>`, usando un protocolo compatible, por ejemplo:

```json
{
  "id": "mi-modelo",
  "protocol": "openai-chat",
  "endpoint": "https://bedrock-runtime.us-east-2.amazonaws.com/openai/v1",
  "model": "ID_REAL_DEL_MODELO",
  "credential": "AWS_BEARER_TOKEN_BEDROCK",
  "maxOutputTokens": 4096,
  "chatTokenLimit": "max_tokens",
  "chatUsage": false
}
```

La clave se aporta mediante la referencia de entorno o el mecanismo de claves existente; nunca se escribe en el JSON. Ajustar el protocolo, los límites y las opciones al modelo.

## Amazon Bedrock por SSO / perfil IAM

Con AWS CLI v2 instalado, usar el perfil ya configurado por el usuario. Si es SSO, iniciar la sesión con `aws sso login --profile NOMBRE` cuando corresponda. Configurar el mismo perfil SCode anterior, quitando `credential` y agregando:

```json
"authentication": {
  "type": "sigv4",
  "profile": "NOMBRE",
  "region": "us-east-2",
  "service": "bedrock"
}
```

La firma HTTP utiliza las credenciales temporales del perfil seleccionado. No cambia la configuración AWS. La región y el servicio deben coincidir con el endpoint. Para Mantle, usar su URL y servicio de firma correspondientes. Runtime no expone el catálogo OpenAI GET /models; usar el ID manual. Mantle permite el catálogo compatible. No todos los modelos ofrecen todos los protocolos, streaming ni herramientas.

Referencias: https://docs.aws.amazon.com/bedrock/latest/userguide/inference-chat-completions.html y https://docs.aws.amazon.com/cli/latest/reference/configure/export-credentials.html.

Validación pendiente: typecheck, pruebas locales de proveedores y prueba explícita por el propietario con cada tipo de credencial. No se realizaron llamadas de inferencia.
