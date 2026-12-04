# Reconocimiento funcional: línea base, superficies y brechas

## Qué está fijado y qué no

La única ancla inmutable de versión que esta entrega fija es la CLI **Claude Code v2.1.337**, publicada el **2026-12-04 19:25:32 UTC**, tag `v2.1.337`, commit completo `b7726e05be241ee866a4f396997003165854854e`. Véanse el [release oficial](https://github.com/anthropics/claude-code/releases/tag/v2.1.337), la [referencia del tag](https://api.github.com/repos/anthropics/claude-code/git/ref/tags/v2.1.337) y el [árbol en ese commit](https://github.com/anthropics/claude-code/tree/b7726e05be241ee866a4f396997003165854854e) (fuentes S003–S005). El puntero `main` observado fue `2287e8ceed6e46623a5b913308515db683e25fbe`, fechado 2026-11-26; **no** es el baseline ni se sustituye por un SHA no confirmado.

Las páginas de documentación de Anthropic son vivas: se consultaron el 2026-12-04 y sirven como evidencia **documentada**, pero no se deben presentar como snapshot del tag. Escritorio, extensiones IDE, móvil, web, servicios alojados, administración, disponibilidad por plan/rol/región y flags requieren una versión/build o fecha de observación independiente. El inventario no determina esos perfiles de forma completa. La documentación no demuestra que una función se ofrezca en cada plataforma ni que el artefacto instalado la ejecute.

Por ello, no se marca ninguna función de Claude Code ni de la app prevista como **observada en ejecución** ni como **ausente**. La respuesta externa HTTP de NVIDIA NIM se clasifica como observación de endpoint, no como ejecución de una función del producto. La disponibilidad exacta queda **PENDIENTE** salvo que una fila cite un hecho documental acotado. Un requisito documentado sigue requiriendo recon de caja negra, precondiciones y comparación. Las páginas de `features.csv` se guardan en `FUENTES.csv`: las filas `DIRECTAMENTE_VERIFICADA` fueron abiertas para la afirmación indicada; las filas `ENLACE_OFICIAL_DE_MATRIZ` son referencias originales por cotejar por sección y versión.

## Inventario de superficies × familias

La tabla cruza las diez superficies del reconocimiento con las familias de la matriz. «Alcance» indica qué requisitos se deben comprobar en esa superficie; **no** afirma que el producto tenga allí la función. `D` significa que se abrió y verificó una fuente oficial para la familia/contrato general; `L` indica enlace oficial de la matriz aún no cotejado por afirmación; `P` significa disponibilidad efectiva, versión y perfil pendientes. No se infiere ausencia de una página no encontrada.

| Superficie | Familias y requisitos que cruzan | Evidencia / estado de disponibilidad |
|---|---|---|
| **S01 CLI/TUI** | Inicio, interacción y herramientas F002–F025; sesiones, contexto, configuración, permisos F026–F044; Skills/extensiones F045–F060; CI/headless F059–F060; multimodelo F098–F117 | `D` en docs generales/CLI (S008, S010–S011, S019, S021); CLI fijada a v2.1.337. `P` para cada opción, entorno, plataforma y estado real; ejecutar casos T002–T060 y T098–T117. |
| **S02 Sesiones y checkpoints** | Crear/reanudar/ramificar F026–F027; restaurar archivos, diálogo o ambos y resumir F028–F031; worktrees F032; paneles/trabajos F053–F055 | `D` para restore/rewind (S019); `L` para la referencia de sesiones (S058); `P` para versión efectiva, retención y efectos observados. T028–T032 exige aislar las tres modalidades. |
| **S03 Ajustes, credenciales y permisos** | Configuración F039–F044; roles/servidor F086–F088; credenciales y endpoint F091–F099; seguridad de Skills F108 | `D` para permisos (S021) y contratos API (S022–S041); `L` para otras páginas de settings/gestión (S066–S070, S106–S108); `P` para precedencia efectiva, rol/plan, aislamiento y almacenamiento. |
| **S04 Extensibilidad** | Skills F045, F100–F110; hooks F046–F047; MCP F048; canales F049; plugins F050–F051; agentes/equipos, trabajos, flujos y horario F052–F058 | `D` para overview/Skills/hooks (S008–S009, S012, S017–S018); `L` para otras páginas de extensiones (S071–S083); `P` para gates/flags, ámbito, ciclo real, precedencia, dependencias y errores. |
| **S05 Escritorio** | Proyectos, sesiones, preview, terminal, diff, revisión F063–F065; integración iOS F065; Skills/ajustes según cliente F045–F048 | `D` para documentación de plataforma (S007); `L` para página específica del simulador (S086); `P` para build/versión, SO, disponibilidad y equivalencia exacta. El tag de CLI no pinnea la app de escritorio. |
| **S06 Editores** | VS Code F066; JetBrains F067; contexto, selección, plan, diff y conexión | `L` en páginas de integración (S087–S088); `P` por versión de extensión/IDE, sistema operativo, cuenta, plan y comportamiento. |
| **S07 Web, móvil y remoto** | Entorno web y movilidad F070–F071; compartir/control remoto F072–F073; móvil F074; proyectos/rutinas/artefactos/Slack F075–F078 | `L` en las referencias a servicios S091–S098; `P` para fecha/build del servicio, plan, región, acceso, identidad, sincronización y estados sin conexión. |
| **S08 CI/API** | Headless y salidas F059–F060; GitHub Actions/GitLab CI F061–F062; endpoints/gateways F093; perfiles/protocolos F098–F117 | `D` para APIs de proveedores (S022–S041); `L` para páginas headless/CI enlazadas (S083–S085); `P` para ejecución, formatos, códigos de salida, credenciales y soporte por deployment. APIs de proveedor no equivalen a Claude Code. |
| **S09 Integraciones** | Chrome/computador F068–F069; PR/revisión/entrega F079–F085; Bedrock/gateway F091–F093; consumo y costes F094–F095 | `D` para protocolos de proveedor (S027–S040); `L` para páginas de integración/revisión/gestión (S089–S105, S111–S115); `P` para permisos/plan, acción efectiva, integración concreta y riesgos. |
| **S10 Administración** | Roles/config administrada/MCP/entornos F086–F090; proveedores F091–F093; telemetría/costes/privacidad F094–F097 | `L` como referencias oficiales de familias S106–S117, aún por cotejar; `P` para SKU, políticas, región, tenant, roles, retención y evidencias de acceso. No se infiere política efectiva solo de la documentación. |

### Familias independientes y criterio de disponibilidad

| Familia | Requisitos originales | Estado útil para implementación |
|---|---|---|
| Inicio, autenticación y ejecución del agente | F001–F006 | Referencias oficiales catalogadas; **pendiente** fijar cobertura por perfil, observar flujo y registrar estados/efectos. |
| Herramientas, entrada y experiencia de terminal | F007–F025 | Herramientas y UX deben inventariarse una a una; documentar argumentos, salida, límites, cancelación, códigos, foco y accesibilidad. No se certifica por similitud de UI. |
| Sesiones, checkpoint, memoria y contexto | F026–F038 | Mantener separados restore de **archivos**, **conversación** y **ambos**. La guía de checkpointing (S019) documenta límites; no asumir rollback de efectos Bash/exteriores, subagentes, enlaces simbólicos o cambios concurrentes. Retención/versión por verificar. |
| Configuración, permisos y aislamiento | F039–F044 | Capturar precedencia, modos, regla efectiva, aprobación/denegación, sandbox y error de política. Los permisos declarados por skill no sustituyen los permisos efectivos del host. |
| Skills, hooks, MCP, plugins y agentes | F045–F058, F100–F110 | Se requiere compatibilidad sin editar `SKILL.md`; cubrir scopes, nombres/colisiones, precedencia, frontmatter/YAML, campos reconocidos e ignorados, argumentos, recursos, invocación, contexto, scripts, hooks, tools, MCP, agentes y dependencias. Consultar S009, S017–S018 y casos derivados de `CASOS-REFERENCIA.md`. |
| Headless, CI y automatización | F059–F062, F076 | No inferir equivalencia desde el modo interactivo. Comprobar stdin/stdout/stderr, formato, streaming, exit codes, eventos, permisos y cancelación. |
| Escritorio, editor, navegador, web y móvil | F063–F078 | Cada binario/extensión/servicio requiere su propia fecha o versión y perfiles admitidos; la documentación viva solo descubre superficie. Disponibilidad y paridad de sesión siguen pendientes. |
| Revisión, PR, administración y privacidad | F079–F097 | Separar capacidades locales de funciones alojadas y de administración. Las funciones que dependen de cuenta/servicio/plan siguen como brecha hasta probar un equivalente público y autorizado. |
| Proveedores y capacidades de modelo | F098–F099, F111–F117 | Cada perfil se identifica por proveedor, protocolo, endpoint/deployment, región si aplica, ID de modelo y ámbito de credencial. No extrapolar soporte de tool calling desde nombre, catálogo, “compatible” o prueba de chat. Ver protocolos abajo. |

**Estado de disponibilidad registrado:** `DOCUMENTADA` describe únicamente una afirmación de la fuente, no el producto instalado; `EXPERIMENTAL` solo se asignará cuando el texto oficial vigente marque la función así y se capture versión/flag; `NO DISPONIBLE` requiere evidencia explícita para el perfil; `PENDIENTE` cubre lo que no se puede fijar con los originales/documentación abierta. En esta entrega no hay perfiles empíricos para marcar como no disponibles o aprobados.

## Contratos transversales que deben mantenerse separados

### Checkpoints y recuperación

Los tres objetivos son diferentes: (1) restaurar los archivos sin cambiar el historial conversacional; (2) restaurar la conversación sin tocar el árbol de archivos; (3) restaurar ambos. Cada objetivo requiere hashes del repo desechable, cursor/turno, estado previo/posterior, cambios ajenos al cambio asistido, cancelación y recuperación. Añadir casos de cambios de terminal/Bash, modificaciones externas, subagente, symlink y concurrencia; conservar lo ajeno al alcance del checkpoint y mostrar conflictos en vez de resolverlos silenciosamente. La documentación de referencia advierte límites de checkpoint (S019); la semántica exacta debe validarse contra la build instalada.

### Skills y extensiones

El formato compatible, skill descubierta, skill invocada y skill ejecutada son cuatro estados distintos. Una importación/lista no acredita ejecución. Registrar origen, raíz, scope, namespace, colisión, regla ganadora, YAML y frontmatter, campos ignorados, parámetros, recursos relativos, herramientas, scripts, hooks, contexto separado, salida, dependencias y error. `allowed-tools` o metadata no concede permiso efectivo: comprobar la política y consentimiento del ejecutor. Si falta runtime, MCP, herramienta o servicio externo, etiquetar `BLOQUEADA_POR_DEPENDENCIA`, no alterar el archivo y no simular el resultado.

### Proveedores

Una petición de capabilities es por **perfil**, no por marca. Mantener adaptadores y suites distintas para:

- OpenAI **Chat Completions** (`/v1/chat/completions`) y **Responses** (`/v1/responses`): objetos de llamada, respuestas de herramienta y streaming propios de cada API (S022–S023).
- Anthropic **Messages API** (`/v1/messages`): `tool_use`, `tool_result` y correlación `tool_use_id`; no es Claude Code ni su CLI (S024, S041).
- Google AI Studio **GenerateContent** (REST `v1beta`), **Vertex AI GenerateContent** (proyecto/región/deployment) e **Interactions API** son contratos separados (S025–S026, S036–S037).
- Amazon Bedrock **Converse/ConverseStream** y `InvokeModel` no se fusionan; el uso, IDs de herramienta, respuesta y streaming dependen del modelo/región (S027–S028, S038–S040).
- NVIDIA NIM hosted (`integrate.api.nvidia.com`) es distinto de contenedor NIM local. S118 documenta el contenedor; S119 es el listado hosted observado; S120 documenta acceso de desarrollador y S121 declara function calling en la ficha de GLM-5.3-Flash. Cada evidencia tiene alcance propio y ninguna sustituye la respuesta de una llamada del perfil exacto. El 2026-12-04 `GET /v1/models` respondió HTTP 200 y listó 31 IDs, incluido exactamente `z-ai/glm-5.3-flash` (S119). Una única sonda sintética a `POST /v1/chat/completions` con ese ID devolvió HTTP 403 y `{"status":403,"title":"Forbidden","detail":"Authorization failed"}` (S122). No hubo respuesta del modelo ni `tool_call`; acceso bloqueado y capacidad INDETERMINADA, no ausencia de soporte. No se reintentó.
- Ollama `/api/chat` nativa no es Ollama `/v1` compatible; soportes y límites varían entre endpoints y modelo local (S032–S033).
- vLLM depende de parser, chat template, backend, flags y versión; Azure/Microsoft Foundry depende de API y deployment/model version (S034–S035).

La sonda de aceptación es sintética, de una sola llamada autorizada y sin efectos: declarar una herramienta inocua; exigir llamada estructurada con `id`/correlación y argumentos válidos; validar la devolución del resultado bajo el mismo ID; observar respuesta final. El 2026-12-04 se intentó una vez este sondeo en NVIDIA NIM hosted con `z-ai/glm-5.3-flash`; `POST /v1/chat/completions` devolvió HTTP 403 `{"status":403,"title":"Forbidden","detail":"Authorization failed"}` (S122). No hubo respuesta del modelo, `tool_call`, resultado correlacionado ni continuación; el acceso quedó `BLOQUEADO` y la capacidad `INDETERMINADA`. No hubo reintento. Streaming se prueba aparte; ningún caso de streaming se ejecutó. `401`, `403`, `429`, timeout, `5xx`, error de transporte, truncamiento o respuesta solo textual no demuestra ausencia de tool calling.

## Artefacto auxiliar y límites del reconocimiento

`ClaudeSetup.exe` se trató solo como evidencia auxiliar estática: PE32+ GUI x86-64, 7.932.064 bytes, nueve secciones, SHA-256 registrado en S016. No se ejecutó, descompiló ni copió su código; firma, producto y versión no quedaron determinados. Por tanto, no fija una versión de Desktop ni una paridad de instalador.

No se abrió Codex, no se inició ningún servicio, no se modificaron los originales ni se ejecutaron tests del producto. Sí se consultó una vez `GET /v1/models` en NVIDIA NIM hosted (HTTP 200; 31 IDs, incluido `z-ai/glm-5.3-flash`) y se hizo una única sonda sintética autorizada a `POST /v1/chat/completions`, bloqueada con HTTP 403 (S119, S122); no se usó Gemini, no se hicieron pruebas de carga ni se activaron servicios o planes. La clave no se expuso. Las matrices originales siguen intactas: F001–F117 y T001–T117. Hay 108 filas de referencia y 9 extensiones propias; los nueve requisitos propios no se cuentan como prestaciones de Claude Code.

## Fuentes principales

El índice trazable completo está en [`FUENTES.csv`](FUENTES.csv). Fuentes directamente abiertas de mayor peso: [baseline v2.1.337](https://github.com/anthropics/claude-code/releases/tag/v2.1.337) y [tag/commit](https://api.github.com/repos/anthropics/claude-code/git/ref/tags/v2.1.337); [plataformas](https://code.claude.com/docs/en/platforms); [overview](https://code.claude.com/docs/en/features-overview); [Skills](https://code.claude.com/docs/en/skills); [CLI](https://code.claude.com/docs/en/cli-reference); [checkpoints](https://code.claude.com/docs/en/checkpointing); [permisos](https://code.claude.com/docs/en/permissions); y las especificaciones de protocolos enlazadas en S022–S041. Las afirmaciones específicas por función deben cotejarse contra la sección y el perfil exactos antes de cerrar cada fila.
