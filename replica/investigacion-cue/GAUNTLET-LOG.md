# Gauntlet documental: registro de pasadas y puertas

## Alcance del dictamen

Este gauntlet evalúa los **seis documentos de investigación y handoff** y su trazabilidad con los originales. No evalúa la app ni la paridad de Claude Code: no se ejecutó producto, no se hizo comparación de caja negra ni se cerró ningún requisito. Se hizo una sola sonda sintética autorizada a NVIDIA NIM hosted; quedó bloqueada con HTTP 403 y no produjo respuesta del modelo ni evidencia de capacidad. Las pasadas documentales y esa observación puntual se distinguen como evidencia de tipos diferentes.

## Pasada 1 — cobertura y detección de fallas

- Se releen las instrucciones, autorización, checklist, matrices originales `features.csv`/`test-cases.csv`, recon, arquitectura, Skills, capacidades de modelo, paridad, build-log y diseño local.
- Se comparan las referencias de baseline: release/tag CLI `v2.1.337`, `b7726e05be241ee866a4f396997003165854854e`; el puntero `main` observado `2287e8ceed6e46623a5b913308515db683e25fbe` permanece separado y no se usa como baseline.
- Script inicial de PowerShell: 117 features y 117 casos; IDs únicos; 0 features sin caso, 0 casos huérfanos; 9 extensiones propias (y 108 requisitos de referencia). No se tocó ninguna fila original.
- Fallas encontradas: el índice existente terminaba en S035 y necesitaba entradas exactas para el contrato Google AI Studio GenerateContent/Models, bloques de Bedrock y streaming de Anthropic Messages. Además, faltaban filas separadas para 76 URLs oficiales únicas enlazadas por la matriz. Los hallazgos atribuidos a unidades de investigación no se aceptaron automáticamente: las etiquetas anteriores de agentes se reasignan solo por título contra la matriz.
- Una ronda de investigación inicial estaba contaminada y quedó excluida. La nota heredada menciona una ronda corregida de 15 unidades, pero el artefacto inspeccionado `mcp-run-4230383f46e21d40d847e0c7ff697700.json` solo contiene una respuesta de “Workflow queued”, no un informe final. No se cuenta esa ronda como evidencia ni se reutilizan sus etiquetas. `mcp-run-a32fd5c46abe6fcbba8a8dd3300d1460.json` permanece excluido.

**Resultado de pasada:** fallas de trazabilidad y de clasificación detectadas; ningún dato de API/proveedor o producto observado. Se avanza a corrección documental.

## Pasada 2 — corrección de cobertura y evidencia

- Se agregan S036–S041 con referencias oficiales abiertas para: Google AI Studio GenerateContent y Models API; Bedrock ToolUseBlock, ToolResultBlock y ConverseStream; y streaming de Anthropic Messages. Se explica que son contratos de API, no pruebas de Claude Code ni de capacidad de un modelo concreto.
- Se agregan S042–S117, una fila para cada una de las 76 URLs oficiales distintas enlazadas por la matriz original y aún no cotejadas por afirmación. Se marcan `ENLACE_OFICIAL_DE_MATRIZ; afirmación por perfil queda pendiente`, sin vender una URL como observación directa.
- Se corrige F091 (`AWS Bedrock y credenciales AWS`): los recursos directos S027–S040 describen APIs/protocolos AWS, pero no prueban la integración de Claude Code; su fuente específica S111 queda como enlace por cotejar, por lo que F091 sigue `PENDIENTE`.
- Se explicita en RECON la distinción `D` (fuente directa), `L` (enlace oficial no cotejado por afirmación) y `P` (perfil/disponibilidad pendiente). Las nueve extensiones propias F098–F099 y F111–F117 quedan `PENDIENTE` aunque las APIs estén documentadas.
- Se prepara una delta independiente de 117 filas; no se cambia `features.csv` ni `test-cases.csv`. Se copian los 117 casos originales a `CASOS-REFERENCIA.md` y se agregan 41 IDs hijos `D-*`: 5 checkpoints, 14 Skills/dependencias, 11 perfiles de protocolo y 11 detección/capacidades. Todos están identificados como diseñados/no ejecutados.
- El handoff establece autorización expresa y confirmación de cuota antes de Codex; secuencia Codex → La Dot → Sebastián, con responsabilidades distintas y sin permitir que una revisión documental se convierta en resultado de prueba.

**Resultado de pasada:** las brechas pasan a estar señaladas y trazables; no se convierten en funciones aprobadas.

## Pasada 3 — revisión crítica y validación final

Cotejos realizados en Windows sobre los archivos finales antes de cerrar la bitácora:

| Comprobación | Resultado |
|---|---|
| CSV originales (`features.csv`, `test-cases.csv`) y entregables CSV parseables con lector estricto de Windows | Sí; anchura uniforme, sin filas vacías. |
| Cobertura original | F001–F117 y T001–T117; 117/117 IDs y relaciones caso–requisito cotejadas. |
| Integridad del índice | S001–S122 consecutivos, sin IDs repetidos; 122 fuentes; todas las URLs `doc` no vacías de la matriz aparecen en `FUENTES.csv`. |
| Cobertura del delta | 117 filas; mismo conjunto F que el original; cada caso enlaza con el caso original y cada referencia de fuente resuelve a S válido, incluidos S118–S122. |
| Trazabilidad de casos | 117 casos originales en el documento, sin duplicados; 41 IDs derivados sin colisiones entre sí. |
| Estados de ejecución/paridad | 0 filas cerradas: original y réplica siguen `PENDIENTE_SEBASTIAN`, auditoría `PENDIENTE`, dictamen `ABIERTO`. |
| URLs repetidas en fuentes | Dos duplicados intencionales, ambos secciones distintas: Skills S009/S017 y CLI S010/S020. No son IDs duplicados. |
| Baseline y límites | SHA completo coincide; main separado; docs vivos no se presentan como snapshot; Desktop/IDE/móvil/web siguen sin build independiente. |
| Pruebas externas | NVIDIA NIM hosted: `GET /v1/models` HTTP 200, 31 IDs incluido `z-ai/glm-5.3-flash`; una sola sonda `POST /v1/chat/completions` con ese modelo respondió HTTP 403 `Authorization failed` (S119, S122). Sin respuesta de modelo/tool call/continuación; no reintentos, Gemini, carga, activación de servicios ni tests de producto. |

## Pasada 4 — sonda puntual autorizada de NVIDIA NIM

- El listado de modelos del endpoint hosted respondió HTTP 200 y contenía 31 IDs, entre ellos exactamente `z-ai/glm-5.3-flash` (S119). El listado no acredita capacidades.
- Se envió una sola solicitud sintética de detección de herramientas a `POST https://integrate.api.nvidia.com/v1/chat/completions` con ese ID exacto. Respuesta literal: HTTP 403 `{"status":403,"title":"Forbidden","detail":"Authorization failed"}` (S122). No hubo respuesta del modelo, `tool_call`, retorno de herramienta ni continuación.
- Dictamen de esta observación: acceso a la llamada `BLOQUEADO`; tool calling `INDETERMINADO`. No se interpreta como ausencia de soporte; no se reintentó. No se hicieron pruebas de carga, no se usó Gemini, no se activaron servicios/planes y no se enviaron datos de repositorio.
- Se actualizaron únicamente los seis documentos finales; los campos de resultados, auditoría y dictamen de paridad de DELTA permanecen sin cerrar.

## Puertas G1–G5

| Puerta | Criterio | Dictamen documental |
|---|---|---|
| **G1 — Cobertura** | Conservar los 117 requisitos/casos, extensiones y superficies sin recortar filas. | **PASA.** Los originales y el delta tienen 117 IDs enlazados; nueve extensiones permanecen identificadas por separado. |
| **G2 — Evidencia** | Baseline/fuentes identificables; cada afirmación separa observación, documentación, inferencia y pendiente. | **PASA CON BRECHAS EXPLÍCITAS.** Baseline CLI fijado y fuentes clasificadas; 76 páginas de matriz siguen siendo referencias oficiales por cotejar. No hay observaciones de runtime del producto. Solo se observaron respuestas HTTP de NVIDIA NIM; la capacidad quedó indeterminada. |
| **G3 — Casos límite** | Incluir errores, permisos, cancelación/interrupción, reconexión/reanudación y concurrencia donde aplica. | **PASA COMO DISEÑO DE CASOS.** 41 derivados cubren checkpoints, Skills y protocolos/capacidades; ninguno se ejecutó. |
| **G4 — Trazabilidad** | Cada requisito enlaza caso, fuente y resultado/veredicto separado. | **PASA.** 117 filas de delta enlazan ID, caso y fuente; resultados y auditoría quedan abiertos. |
| **G5 — Revisión crítica** | Detectar extrapolaciones, IDs erróneos, claims de producto o uso de evidencia inválida. | **PASA PARA ESTA ENTREGA DOCUMENTAL.** Se corrigieron F091 y el estado de enlaces no abiertos; rondas contaminadas/no disponibles excluidas; no se afirma paridad ni prueba. |

## Bloqueos y revalidaciones pendientes

1. Cotejar por sección y versión cada fuente S042–S117; fijar builds, planes, roles, flags y regiones de escritorio, IDE, web, móvil, remoto y administración. Una página viva o enlace oficial no cierra disponibilidad.
2. Ejecutar reconocimiento de caja negra del original con la versión y los perfiles autorizados; documentar lo realmente observado y cualquier comportamiento distinto de la documentación.
3. Los 117 casos originales y los 41 derivados están pendientes; Sebastián debe ejecutar y aportar las pruebas de referencia y réplica tras la autorización de implementación. Codex no ejecuta el producto y La Dot no sustituye esa prueba.
4. La capacidad de tools de cada proveedor requiere sondas puntuales autorizadas, sintéticas y por endpoint/modelo/protocolo. Para NIM hosted se intentó una sola llamada exacta; HTTP 403 bloqueó el acceso y deja la capacidad indeterminada (S122). 401/403, 429, timeout y errores de transporte nunca cuentan como ausencia.
5. Codex permanece bloqueado hasta autorización expresa de Sebastián y confirmación de cuota. La Dot no tiene código que auditar todavía.

**Dictamen final del gauntlet:** paquete documental apto como handoff trazable con brechas explícitas. **Paridad funcional: no evaluada.** La observación de NIM hosted fue un HTTP 200 del listado y un HTTP 403 en la sonda; no confirmó ni descartó tool calling. No usar este dictamen para declarar producto implementado, probar compatibilidad universal de Skills, confirmar capacidades de modelos ni cerrar fases de desarrollo.

## Revisión de publicación de SCode

Se conserva esta bitácora de Cue como historial. En la matriz de trabajo se separó la observación HTTP de NVIDIA NIM de la evidencia de cada requisito de la app. Nueve requisitos multimodelo quedan PENDIENTE con observacion_api y notas conservadas. No cambian IDs ni dictámenes. La evidencia de instalación y del escritorio, las capturas y el paquete de Cue se conservan como materiales históricos; no acreditan paridad.
