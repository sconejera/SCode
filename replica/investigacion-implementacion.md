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

## Revisión del informe final «Investigación profunda SCode CLI» (2026-12-04)
Informe recibido en el chat, marcado completado por la interfaz; pasos internos de compatibilidad y comparación aún figuraban en progreso/pendientes. No adjunta citas, commits externos verificados, resultados de pruebas ni informe técnico exhaustivo. La afirmación del informe de haber actualizado GitHub describe cambios anteriores: la base real inspeccionada fue 01bba11f6643d81d69433a0165f6e1cd19906cbf. Esta revisión incorpora sus aportes, no acredita trabajos no observados. Su propuesta OT-SCODE-002 organiza M01 infraestructura/distribución, M02 contratos/eventos, M03 ciclo, M04 tools, M05 permisos, M06 sesiones/memoria, M07 checkpoints, M08 contexto, M09 proveedores/router, M10 multiagente, M11 skills, M12 adjuntos/browser, M13 aprendizaje, M14 integraciones. Se integran todos en INSTRUCCION-GENERAL-CODEX.md, preservando alcance y decisiones.
 
| Afirmación/propuesta del informe | Decisión tras contraste |
|---|---|
| Bun o Node 24; comando cleo/clo | Bun obligatorio, comando scode. No cambio de runtime ni nombre. |
| PTY POSIX y node-pty respaldo Windows | Documentación Bun 1.3.14 ya confirma ConPTY nativo. Probar Bun.Terminal primero; alternativa condicionada a evidencia. |
| Binario Bun con SQLite y assets incrustados | Recursos estáticos posibles; estado mutable externo persistente, validar paquete en máquina limpia. |
| Plan/Act | Modos opcionales; ciclo Claude Code observable, flexible y orientado a objetivos es obligatorio. |
| Checkpoint antes de cada acción | Journal de efectos y snapshots de mutaciones de archivos; no universalizar rollback ni duplicar snapshots de lecturas. |
| Browser visible o headless | Visible desde CLI obligatorio; headless adicional, no sustituto. |
| Electron e integraciones opcionales | Desktop opcional para ejecutar CLI; no eliminar integraciones ni superficies de la matriz. |
| MegaCave, RTK, Token Efficiency | También Ponytail FULL, conforme a AGENTS.md. No ejecutar pruebas de producto por Codex; propietario las ejecuta. |
| Primera entrega con comandos reales | Mantener primera entrega completa según especificación, incluidas skills aprendidas, multiagentes, adjuntos y browser. |

### Contraste documental independiente (fuentes primarias)
| Fuente | Patrón documentado y aplicación original |
|---|---|
| [Bun 1.3.14](https://bun.com/blog/release-notes/bun-v1.3.14) y [Spawn](https://bun.com/docs/runtime/child-process) | ConPTY Windows y openpty POSIX. Validar diferencias de flags, resize, exit, cancelación y árbol de procesos. |
| [Bun 1.4.3](https://bun.com/blog/release-notes/bun-v1.4.3) | Corrección de fuga de terminal Windows tras exit. Fijar versión estable que incluya correcciones relevantes, no asumir que versión mínima es suficiente. |
| [SQLite](https://bun.com/docs/runtime/sqlite), [loaders](https://bun.com/docs/bundler/loaders), [compiler](https://bun.com/docs/compiler), [compatibilidad](https://bun.com/docs/compiler/compatibility) | DB integrada y recursos incrustables; persistencia mutable externa, ensayo limpio por plataforma, módulos nativos y assets explícitos. |
| [Playwright browsers](https://playwright.dev/docs/browsers), [introducción](https://playwright.dev/docs/intro) | Modo headed y headless, distribución de navegadores diferenciada. Probar Chromium visible, usuario interviene, Bun compilado y WSL gráfico. No está demostrada compatibilidad del paquete SCode. |
| [Claude Code: funcionamiento](https://code.claude.com/docs/en/how-claude-code-works) | Bucle modelo/herramientas, contexto, persistencia, subagentes. Implementar equivalencia observable y controlador propio de éxito con evidencia; no atribuir código interno. |
| [OpenCode: agentes](https://opencode.ai/docs/agents), [permisos](https://opencode.ai/docs/permissions), [tools](https://opencode.ai/docs/tools/) | Perfiles de agente, herramientas y políticas. Diseñar contratos propios; no replicar reglas de autoridad incompatibles ni asumir permisos heredados. |
| [Hermes: skills](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills), [trabajar con skills](https://hermes-agent.nousresearch.com/docs/guides/work-with-skills), [catálogo](https://hermes-agent.nousresearch.com/docs/reference/skills-catalog) | Catálogo, creación/actualización por agente, precedencia y persistencia. Diseñar ciclo propio de experiencia, validación, versión y reutilización; no importar motor ni código. |
| [Aider: mapa de repositorio](https://aider.chat/docs/repomap.html), [formatos de edición](https://aider.chat/docs/more/edit-formats.html) | Contexto conciso con símbolos/dependencias y formatos adaptables al modelo. Evaluar mapa acotado opcional y contratos de edición robustos, no copiar algoritmos ni prompts. |
| [Cline: tareas](https://docs.cline.bot/core-workflows/task-management) | Objetivo por tarea, historial, métricas, compactación, checkpoints y reanudación. Implementar continuidad propia y Plan/Act opcional según especificación. |

Fuentes públicas revisadas para esta consolidación; no se fijan commits externos ni certifican todas las versiones, licencias o mecanismos internos. No se ejecutaron Bun, Playwright, Electron, modelos ni pruebas de producto; no se inicia Codex. Verificación detallada de código/commits/licencias y compatibilidad efectiva sigue pendiente, debe aportarse evidencia en H0 y bloques pertinentes sin reducir alcance.
