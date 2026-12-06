# Conexiones configurables por el usuario

**Decisión vigente:** conectar todos los proveedores desde la TUI de `scode`, sin ejecutar comandos externos como requisito de uso. Conservar estos contratos de conexión, incluida autenticación Bedrock por perfil AWS/SSO y API Key. No crear proveedores obligatorios ni nativos.

SCode no asigna cuentas ni modelos por proveedor. El usuario configura ID, protocolo, URL, modelo y autenticación. Los adaptadores de protocolo existentes siguen disponibles. No hay SDK de inferencia de AWS incluido ni llamadas automáticas para iniciar sesión.

## Asistente de conexión

En la TUI objetivo, ejecutar `scode`, abrir `/connect` y seleccionar Amazon Bedrock. El asistente de conexión existente se recupera desde el comando interno `scode profile connect [amazon-bedrock]`. El asistente ofrece **Perfil AWS (SSO o perfil con nombre)** y **Bedrock API Key**. Elige región, endpoint, protocolo e ID del modelo. Para SSO, selecciona un perfil AWS CLI existente y, si quieres, inicia sesión SSO desde el asistente. Para API Key, indica una variable de entorno o introduce la clave oculta; esta última requiere que el almacén de secretos del sistema operativo (Bun.secrets) esté disponible. No hay fallback de escritura a un almacén menos seguro. Los perfiles existentes no se sobrescriben; el comando no realiza inferencia ni elige proveedores automáticamente.

Los demás proveedores conservan los perfiles JSON configurables. La conexión debe integrarse en la TUI, no exigir al usuario el asistente de terminal numerado por separado. El flujo integrado queda pendiente de implementación y pruebas.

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


## Decisión de continuidad y trazabilidad (2026-12-05)

Los avances de `69caad7` (autenticación configurable) y `23acc45` (asistente de conexión) quedan documentados en [la bitácora](../replica/build-log.md). Mantener ambos métodos de conexión, API Key y perfil AWS/SSO, sin proveedores nativos, obligatorios ni preferentes. Preservar los protocolos y perfiles configurados por el usuario.

No agregar ni imponer requisitos nuevos, eliminar conexiones, ni encargar modificaciones fuera del alcance pedido. Las mejoras se pueden sugerir, pero requieren aprobación expresa del propietario antes de incorporarse a una orden de trabajo o ejecutarse. Aplicar [AGENTS.md §5](../AGENTS.md).

La verificación técnica continúa pendiente; no confundir la existencia de código y casos de prueba con resultados ejecutados.

**Configuración global del cliente:** integrar un menú de ajustes y conexiones globales accesible desde la TUI de `scode`. Un usuario sin conocimientos técnicos debe poder seleccionar un proveedor y conectarlo introduciendo su API Key, o iniciar sesión mediante Auth0 (cuando sea el mecanismo utilizado por ese proveedor) o SSO, según las opciones que realmente admita el proveedor. Usar el flujo oficial de autenticación correspondiente; no exigir edición manual de JSON, variables de entorno ni comandos separados para el uso normal. Persistir y reutilizar las conexiones globales entre proyectos, sesiones, perfiles y subagentes. Mostrar conexiones y modelos disponibles, permitir añadir, editar o retirar conexiones y seleccionar modelo desde el cliente. Mantener configuración de endpoint, protocolo, catálogo o ID manual para modelos propios y proveedores compatibles; conservar Bedrock mediante perfil AWS/SSO o API Key. Ningún proveedor, cuenta o modelo obligatorio. Auth0 no es un requisito universal ni debe implantarse como servicio obligatorio de SCode.

**Elección de modelos de subagentes:** el propio Orquestador identifica los roles necesarios para el objetivo, presenta los subagentes propuestos y pregunta al usuario qué proveedor y modelo de IA quiere asignar a cada uno desde la misma TUI. El usuario elige entre sus conexiones y modelos compatibles, incluidos modelos propios mediante endpoints compatibles. No asignar ni sustituir modelos por cuenta propia. Tras recibir la elección, Orquestador delega, coordina, integra resultados y continúa hacia el objetivo. Si incorpora otro subagente, pregunta qué modelo desea asignarle; conserva las asignaciones existentes. La elección de modelo es configuración, no una confirmación de ejecución por herramienta.

Estado: diseño aprobado, implementación y pruebas pendientes. Las opciones de conexión descritas son objetivo del producto, no afirmación de compatibilidad ya verificada.
