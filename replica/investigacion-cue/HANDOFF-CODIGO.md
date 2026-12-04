# Handoff de especificación a implementación

## Estado de autorización

Este paquete es **especificación y diseño de pruebas**, no autorización para implementar. No iniciar, reanudar ni enviar tareas a Codex hasta que Sebastián autorice expresamente el inicio y confirme la cuota. La autorización no se infiere de la existencia de estos documentos. En esta tarea no se abrió Codex, no se iniciaron servicios ni se modificaron originales. Con permiso específico se consultó una vez el listado hosted de NVIDIA NIM (HTTP 200) y se hizo una sola sonda sintética al endpoint/modelo exactos, bloqueada con HTTP 403 (S119, S122); no hubo respuesta del modelo ni evidencia de tool calling.

El alcance es paridad funcional comprobable con Claude Code, no una propuesta de MVP. El baseline CLI fijado es tag `v2.1.337`, commit `b7726e05be241ee866a4f396997003165854854e`; las demás superficies requieren su propia fecha/build y perfiles. Revisar primero [RECON-CUE.md](RECON-CUE.md), después [DELTA-PARIDAD.csv](DELTA-PARIDAD.csv), [CASOS-REFERENCIA.md](CASOS-REFERENCIA.md), [FUENTES.csv](FUENTES.csv) y [GAUNTLET-LOG.md](GAUNTLET-LOG.md). Las matrices originales `replica/features.csv` y `replica/test-cases.csv` son la fuente de IDs y deben conservarse sin borrar o reemplazar filas.

## Responsabilidades y puertas

| Responsable | Tarea permitida | No debe declararse como |
|---|---|---|
| **Codex** | Escribir el código y preparar/actualizar los casos autorizados. Entregar diff/commit si existe, archivos tocados, IDs, comandos para que Sebastián pruebe y bloqueos. | Auditoría independiente ni resultados de ejecución de producto. |
| **La Dot** | Revisar estáticamente el diff y documentos pertinentes frente a este paquete; registrar hallazgos, evidencia y dictamen; reauditar cambios. | Implementadora, ni ejecutora de las pruebas de producto. |
| **Sebastián** | Autorizar la cuota; preparar el entorno; ejecutar casos de referencia y réplica con el mismo perfil/fixture; aportar logs y resultados. | Función que el código o una auditoría documental puedan simular. |

Orden obligatorio: **implementación autorizada → auditoría independiente de La Dot → pruebas de Sebastián → reconciliación de DELTA/PARITY**. Un `yes`/aprobado requiere evidencia del original y de la réplica, auditoría y casos exitosos pertinentes. Un bloqueo, caso parcial, falta de acceso o resultado no aportado permanece abierto y dentro del alcance. Cada cambio en código, versión, endpoint, modelo, permisos o fixture invalida evidencia afectada hasta repetirla.

## Herramientas y restricciones previas

Antes de escribir código en una sesión autorizada, cumplir `AGENTS.md`: cargar MegaCave, RTK, Ponytail FULL y Token Efficiency; confirmar RTK en la terminal usada y no retirar su hook. Las instrucciones originales registran RTK 1.3.0 instalado y hook Bash configurado, pero su uso en la sesión futura debe demostrarse. Si una dependencia obligatoria falta, detener escritura e informar bloqueo; no sustituirla ni afirmar que se usó.

No modificar ni publicar el instalador, producto de referencia, repositorios de terceros o servicios externos. No usar Claude Code, OpenCode ni otro agente como motor/dependencia de runtime. Crear **marca, recursos y motor de agente propios**. Usar APIs públicas configuradas por el usuario y credenciales custodiadas por almacén seguro del sistema; nunca guardar valores secretos en código, fixtures, logs, exportaciones o perfiles de evidencia. Sin autorización específica, no llamar endpoints con costo, activar servicios, crear recursos, desplegar o publicar.

## Cobertura y estructura de la implementación

El inventario original contiene **117 requisitos F001–F117** y **117 casos T001–T117**: 108 requisitos de referencia y 9 extensiones multimodelo propias. Los IDs no se renumeran ni eliminan. Para dividir un requisito, añadir un ID hijo no colisionante, conservar `parent_feature_id`/`parent_case_id` y mantener la fila padre en la matriz. No alterar el original para cambiar denominador. Cada fila del delta tiene campos para precondiciones, parámetros, precedencia, estados, resultado visible, efectos/persistencia, errores/recuperación, aceptación, resultado de referencia, resultado de réplica, auditoría y dictamen.

El diseño local propone un núcleo propio con servicios de sesión/turno/checkpoint, proveedor-adapters, ejecutor con permisos efectivos, integraciones y clientes que comparten los mismos contratos. Es una propuesta, no un hecho de paridad: registrar y revisar decisiones de arquitectura antes de implementar. No ocultar errores ni cambiar proveedor/modelo en fallback. El motor debe separar mensaje/evento del modelo, propuesta de herramienta, permiso del host, ejecución y resultado. Rechazar invocaciones que no sean estructuradas y autenticadas/correlacionadas.

### Skills

Implementar la compatibilidad observable sin modificar los archivos `SKILL.md` originales, cuando estén disponibles las dependencias correspondientes. No equiparar importación con compatibilidad. Distinguir `FORMATO_RECONOCIDO`, `DESCUBIERTA`, `INVOCABLE`, `EJECUTADA` y `BLOQUEADA_POR_DEPENDENCIA`; reproducir scopes y namespaces, regla de precedencia, carga dinámica, comandos legados, YAML/frontmatter (incluidos inválidos y campos ignorados), argumentos/variables, rutas/recursos, invocación manual/automática, contexto separado/fork, agente/modelo, scripts, hooks, herramientas, MCP y subagentes. Las declaraciones de tools en metadata no se convierten en permisos efectivos del host; denegación y consentimiento siguen bajo la política de seguridad.

### Proveedores y capacidades

Mantener adapters separados para OpenAI Chat Completions y Responses; Anthropic Messages; Gemini AI Studio GenerateContent, Vertex GenerateContent e Interactions; Bedrock Converse/ConverseStream e InvokeModel; NVIDIA NIM hosted y contenedor; Ollama `/api` nativa y `/v1`; vLLM y endpoints compatibles/Foundry por deployment. No inferir capacidad por nombre, catálogo, campo `supported`, documento general, una respuesta de chat o salida textual que parece JSON.

Solo un sondeo sintético autorizado puede emitir `CONFIRMADO`: solicitud estructurada → llamada con nombre/ID y argumentos válidos → ejecución de herramienta inocua → resultado correlacionado bajo la misma llamada → continuación observable. Streaming es una prueba independiente. Usar `NO SOPORTADO` solo ante rechazo explícito/contrato inequívoco para el perfil exacto; `INDETERMINADO` para timeout/429/5xx/transporte/truncamiento/respuesta textual; `BLOQUEADO` para 401/403, permisos, cuenta o cuota. Registrar identidad del perfil, fecha, API/version, razón y evidencia. Cambio de endpoint/protocolo/deployment/región/modelo/credencial invalida el estado. Nunca enviar datos del repo a una sonda de capacidad. En esta corrida, una única solicitud sintética autorizada a NIM hosted (`z-ai/glm-5.3-flash`, `POST /v1/chat/completions`) recibió HTTP 403 `Authorization failed` (S122): acceso `BLOQUEADO`, capacidad `INDETERMINADA`; sin respuesta, tool call ni reintento. El listado HTTP 200 de S119 solo confirma que el ID estaba listado, no sus capacidades.

### Checkpoints, cancelación y concurrencia

Implementar y probar por separado: (1) restaurar solo archivos, manteniendo diálogo; (2) restaurar solo diálogo, manteniendo árbol de archivos; (3) restaurar ambos. Agregar cambios externos, comandos Bash, subagentes, enlaces simbólicos, edición concurrente, operación parcial, cancelación, interrupción, reconexión y reanudación. Detectar/mostrar conflictos; no sobreescribir trabajo ajeno ni prometer rollback de efectos fuera del control del checkpoint. Persistir manifiesto/cursor/eventos y comprobar estado antes/después con hash del repo desechable.

## Hitos completos, no recortes de alcance

1. **Recon por superficie:** anclar versión/build/plan/SO/rol/flags; cotejar todos los 117 IDs y subdividir solo con IDs hijos; cada afirmación ligada a fuente oficial y estado de evidencia.
2. **Contratos y seguridad:** diseñar ciclo de turno, estados/eventos, cancelación, permisos, archivos, Git, sesiones, checkpoint, integraciones y custodia de credenciales; especificar degradaciones explícitas.
3. **Flujo vertical autorizado:** perfil proveedor/modelo → detección por deployment → fixture desechable → tool call estructurada aprobada → diff → pruebas preparadas → interrupción/reanudación → restore de archivos sin cambiar conversación; la app no ejecuta prueba original por Sebastián.
4. **Cobertura de todas las familias y superficies:** completar todas las filas F001–F117 y sus condiciones; cubrir CLI, GUI, IDE, CI, web, móvil, remoto, integraciones y administración. Equivalente no disponible se registra como brecha, no se excluye.
5. **Prueba por requisito:** Codex prepara; no ejecuta. La Dot audita el diff sin Codex. Sebastián ejecuta original y réplica; actualiza resultados reales de ambos lados. Conservar versiones, logs saneados y hashes.
6. **Cierre:** solo con la matriz completa, evidencia rastreable, casos límite resueltos, auditoría y pruebas aportadas. No producir porcentaje, claim de paridad, marketing o despliegue a partir de un flujo vertical o una maqueta.

## Salida requerida por hito

- IDs padre/hijo y documentos cubiertos; archivos originales leídos y archivos nuevos/cambiados.
- Diff/commit y notas de diseño; build/versiones y comandos para que Sebastián ejecute las pruebas.
- Para cada requisito: fuentes y estado `OBSERVADA`/`DOCUMENTADA`/`INFERIDA`/`PENDIENTE`, perfil exacto, caso, precondiciones, parámetros, precedencia, eventos/estados, salida visible, efectos y persistencia, error y recuperación.
- Prueba original y réplica como columnas independientes; logs/capturas saneadas, hash de fixtures, resultado de auditoría y dictamen.
- Bloqueos por plan, credencial, región, sistema, dependencia, autorización o falta de evidencia; no reemplazarlos por suposiciones.

La entrega actual solamente prepara esta especificación. No acredita implementación, compatibilidad universal de Skills, soporte de tool calling por el perfil NVIDIA NIM probado, tests de producto ejecutados ni paridad funcional. El perfil tiene evidencia documental de function calling, un ID observado en el listado y una sonda de chat bloqueada con capacidad indeterminada; no equivale a confirmar o descartar soporte.


## Marco externo complementario para implementación (no oficial)

Se añade como proceso adicional, **no como requisito oficial de Claude Code** ni como evidencia de paridad, el README público de [`Jakeschincariol/replica-skill`](https://github.com/Jakeschincariol/replica-skill/blob/77c9436fb3d18c3d58169efb8caf4fe906b0dc51/README.md), commit `77c9436fb3d18c3d58169efb8caf4fe906b0dc51`, fechado `2026-10-03T12:07:14Z` (mensaje: `The Replica skill: 11 Claude skills, v1.0`; consultado `2026-12-04`). Los contratos y aceptación de cada fase están desarrollados en [`INSTRUCCIONES.md`](../../INSTRUCCIONES.md), sección “Marco adicional de proceso basado en `replica-skill`”. Este apéndice no sustituye los hitos ni las puertas ya definidos en este handoff.

Clean-room obligatorio: rehacer funcionalidad y flujos con código, recursos, palabras e identidad propios; no copiar código, logos, marcas, contenido, activos propietarios ni APIs privadas. Usar fuentes públicas o cuenta propia permitida; no saltar paywalls, autenticación ni términos. No inventar reseñas/citas/números; cada afirmación comercial debe tener enlace y muestra declarada. Rebrand, licencias y revisión de marca antes de lanzamiento. Publicar o desplegar solo con autorización explícita posterior.

### Puertas de las once fases y responsables pendientes

| Fase | Contrato/dependencia principal | Aceptación y quién sigue | Estado/alcance de esta solicitud |
|---|---|---|---|
| recon | Mapa por superficie y versión; fuentes permitidas y matriz original. | Todos los F001–F117/T001–T117 trazables; La Dot documenta, Sebastián ejecuta observación autorizada, Codex consume después. | Documentación de referencia; bloqueos y desconocidos siguen abiertos. |
| architect | Arquitectura propia, APIs/eventos/datos/permisos; depende del recon y APIs públicas. | Trazabilidad total, amenazas/errores/fallbacks explícitos; Codex diseña tras autorización, Sebastián aprueba proveedores/credenciales. | No crear servicios ni usar cuotas. |
| design | Tokens, pantallas, estados, accesibilidad y activos con licencia; depende de recon. | Recursos propios y estados cubiertos; Codex implementa, Sebastián aprueba identidad, La Dot revisa. | No copiar UI/activos ni generar entregables de diseño ahora. |
| build | Código nuevo por flujo vertical y después por matriz; depende de arquitectura/diseño y autorización. | IDs vinculados, pruebas preparadas, sin declarar paridad por una maqueta; Codex escribe, La Dot audita. | Fuera de alcance: escribir código. |
| backend | Contratos de auth, BD, pagos e integraciones públicas; depende de sandbox y secretos autorizados. | Secretos protegidos, permisos mínimos, pruebas sin cargos reales; Codex implementa, Sebastián aporta/valida cuenta propia. | Fuera de alcance: llamadas en vivo, pagos o recursos. |
| test | Plan por T001–T117 y bordes; depende de baselines/fixtures sintéticos equivalentes. | Resultados de referencia y réplica separados, evidencia y bloqueos claros; Codex prepara, Sebastián ejecuta, La Dot audita; ningún S1/S2 abierto para cierre. | Ningún test de producto se considera ejecutado por esta edición. |
| diff | Comparación reproducible de matriz y capturas; depende de corridas comparables. | Mantener los 117 IDs, mostrar toda brecha y no inventar puntaje; La Dot reconcilia, Sebastián entrega resultados, Codex corrige con autorización. | Puntuación nueva fuera de alcance hasta contar con pruebas reales. |
| entrepreneur | Síntesis de reseñas y necesidades; depende de fuentes públicas o datos autorizados. | Cada cita/número enlazado, muestra declarada, nada inventado; La Dot investiga, Sebastián aprueba el enfoque, Codex aplica mejoras aceptadas. | Fuera de alcance: análisis de mercado. |
| brand | Nombre, voz y activos propios; depende de revisión de marca/dominio/licencias. | Rebrand limpio antes de vender; Sebastián aprueba, Codex crea, La Dot verifica. | Fuera de alcance: registros, dominios y arte nuevo. |
| launch | Landing/precios/ficha; depende de marca y afirmaciones verificables. | Límites del canal cumplidos, claims sustentados y sin rankings falsos; Codex prepara, Sebastián aprueba/publica. | Fuera de alcance: marketing o publicación. |
| deploy | Release, preflight, producción, DNS y rollback; depende de todas las fases y autorización. | Preflight aprobado y permiso explícito de Sebastián antes de tocar producción; Codex prepara, Sebastián autoriza el despliegue, La Dot verifica evidencia. | Fuera de alcance: deploy, publicación y activación de servicios. |

La fuente describe un flujo de once skills para réplicas; sus nombres o ejemplos no se convierten en afirmaciones sobre disponibilidad de funciones de Claude Code. Las matrices canónicas `replica/features.csv`, `replica/test-cases.csv` y los casos T001–T117 se mantienen intactos; cualquier desglose futuro usa IDs hijos y conserva la fila padre.