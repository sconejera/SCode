# Investigación técnica para implementación real
Consultada 2026-12-04. Fuentes vivas salvo versiones indicadas. Este documento distingue contratos públicos, decisiones propuestas y pruebas pendientes; no afirma compatibilidad de un binario o modelo concreto.

| Fuente pública | Hallazgo útil | Aplicación y verificación |
|---|---|---|
| [Electron Security](https://www.electronjs.org/docs/latest/tutorial/security) y [IPC](https://www.electronjs.org/docs/latest/tutorial/ipc) | Aislamiento renderer/main y validación de remitente | IPC tipado, scope, payload validado; probar renderer sin acceso a Node |
| [Electron native modules](https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules) y [node-pty](https://github.com/microsoft/node-pty) | ABI nativa y terminal pseudotty | Fijar Electron y rebuild necesario; abrir PTY en instalador real |
| [Node 24 SQLite](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html) | SQLite embebido con API síncrona | Aislar trabajo de DB de UI, dueño único, migraciones, WAL; verificar runtime real |
| [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) | Cifrado de datos local con servicios del SO; API async preferida | Adaptador de secretos, verificación por plataforma, no confundir cifrado con aislamiento |
| [Git worktree](https://git-scm.com/docs/git-worktree) | Múltiples árboles de trabajo asociados al repo | Aislar tareas de edición; revisar refs, limpieza y conflictos |
| [Windows Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) | Gestión de grupos de procesos | Evaluar cancelación de descendientes en Windows; no es sandbox de archivos |
| [OpenAI function calling](https://platform.openai.com/docs/guides/function-calling) | Herramientas estructuradas y resultado correlacionado | Adaptadores separados Responses y Chat Completions; fixture para cada formato |
| [Anthropic tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview) y [streaming](https://platform.claude.com/docs/en/agents-and-tools/tool-use/fine-grained-tool-streaming) | Bloques tool_use/tool_result, deltas de argumentos | Acumular y validar antes de ejecutar; conservar bloques y errores |
| [Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling) | functionCall/functionResponse y metadatos específicos | Preservar firmas de pensamiento cuando las requiere el protocolo; fixture de continuación |
| [AWS Bedrock Converse](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html) y [client tools](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use-client-side.html) | Converse y ConverseStream pueden diferir en soporte | AWS SDK de transporte/credenciales; perfiles por región y modelo, probar streaming aparte |
| [NVIDIA NIM API](https://docs.api.nvidia.com/nim/reference/llm-apis) | Chat Completions en endpoint publicado | Adaptador compatible, sondeo histórico 403 sigue indeterminado |
| [Ollama tool calling](https://docs.ollama.com/capabilities/tool-calling) | API local admite ciclo de herramienta en modelos compatibles | Perfil local nativo, fixtures y prueba real con modelo elegido |
| [Agent Skills](https://agentskills.io/specification) | SKILL.md, frontmatter YAML y recursos opcionales | Descubrimiento y carga progresiva; añadir extensiones Claude Code por evidencia |
| [Claude Code skills](https://code.claude.com/docs/en/skills), [hooks](https://code.claude.com/docs/en/hooks), [subagents](https://code.claude.com/docs/en/sub-agents) | Superficies específicas de skills, hooks y agentes | Inventario por campo/evento/ámbito con fixtures sin modificar paquetes; cotejar con versión fijada |
| [MCP lifecycle 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) | Inicialización, negociación y cierre | Cliente propio o SDK de protocolo, stdio y transporte HTTP según versión negociada; probar capabilities |
| [Claude Code checkpointing](https://code.claude.com/docs/en/checkpointing) | Restauración selectiva y límites de snapshots | Pruebas independientes de archivos y conversación; confirmar retención en baseline |

## Adaptadores: no reducir todos los proveedores al mismo endpoint
| Protocolo | Entrada/salida del ciclo | Particularidad que debe probarse |
|---|---|---|
| OpenAI-compatible Chat Completions / NVIDIA NIM | messages, tools -> tool_calls -> role tool + tool_call_id | diferencias de esquemas, SSE, IDs, finish reason; no asumir soporte por compatibilidad nominal |
| OpenAI Responses | input -> function_call -> function_call_output | conservar call_id y estado/ítems de continuación |
| Anthropic Messages | messages/tools -> tool_use -> tool_result | bloques, orden y streaming; resultado de error |
| Gemini GenerateContent | contents/functionDeclarations -> functionCall -> functionResponse | preservar partes, correlación y metadatos opacos exigidos |
| AWS Bedrock | Converse/ConverseStream -> toolUse -> toolResult | autenticación AWS, región y perfil de inferencia; streaming separado |
| Ollama | /api/chat -> message.tool_calls -> respuesta de herramienta | confirmar por modelo y deployment, no asumir local equivale a tools |
| Otros endpoints públicos configurables | seleccionar adaptador según protocolo documentado, ID manual si no hay catálogo | evitar adaptador universal ficticio; registrar incompatibilidad específica |

Port propuesto: discover(profile), stream(request, signal), normalize(event), continueWithResults(calls, results), probeCapabilities(profile, authorized), usage(response). Mantener mensajes normalizados más representación opaca por proveedor cuando sea necesaria. No traducir una sesión a otro proveedor de modo silencioso; cambio explícito valida posibilidad de continuar o ramificar. Capability record: provider/protocol/endpoint/region/model/credential-scope, declared, observed, checkedAt, reason; chat, tools, streaming, parallel tools, vision, context, usage se evalúan separadamente. Estados confirmado/no soportado/indeterminado/bloqueado. Sonda mínima con herramienta inocua determinista, llamada estructurada y retorno al modelo; no usar repo ni secretos como datos. APIs reales solo con autorización vigente.

## Extensibilidad y equivalencia
Agent Skills es el mínimo interoperable, no la totalidad de Claude Code: enumerar frontmatter extendido, invocación manual/automática, scopes, precedencia, argumentos, recursos, context: fork, allowed-tools, hooks y dependencias; fixtures de distintos autores sin modificar archivos. MCP: negociación de versión/capabilities, lista de tools y cambios, llamada, errores, cancelación y reconexión; autorizar ejecución en host, no confiar ciegamente en annotations. Hooks: inventariar cada evento y comportamiento de timeout, exit code, JSON y política por perfil. Subagentes: configuración por rol/modelo, contexto separado, límites y resultados. Plugins: manifest y componentes, origen y ámbitos, instalación/actualización/desinstalación, errores. Mantener F045–F058 y F100–F110 abiertos hasta comparación.

## Límites
No se ejecutó ningún proveedor, instalador, comando de referencia ni prueba de producto. Las fuentes son documentación, no prueba de paridad, no un inventario de versiones instaladas. No se reemplazan las 122 fuentes de Cue ni se modifica el baseline CLI. No se fija versión exacta de Electron sin comprobar Node embebido y ABI. Las sugerencias de estructura, scripts y dependencias concretas se validarán en el hito correspondiente.
## Decisión posterior: Bun
Las referencias anteriores a Node SQLite y ABI Electron son antecedentes, no selección vigente del runtime. Usar [Bun SQLite](https://bun.com/docs/api/sqlite), [binarios compilados](https://bun.com/docs/bundler/executables) y validar PTY, procesos, módulos nativos, IPC con Desktop opcional y Playwright/Chromium. Consultar [especificación integral](SCODE-CLI-ESPECIFICACION.md) §10 para fuentes del ciclo Claude Code y ejes comparativos de OpenCode, Hermes Agent, Aider y Cline. No se han probado binarios ni modelos; quedan pendientes versiones, licencias y verificación comparativa detallada.
