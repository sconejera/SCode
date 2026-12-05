# SCode | Plan maestro para construir el producto real
Fecha: 2026-12-04. Base auditada: 1424560bd5755c0d90e1f099871d66f91f158ca4. Especificación de trabajo; no evidencia de un producto ejecutable ni autorización para iniciar Codex. La meta sigue siendo la paridad funcional total de Claude Code en perfiles verificables, con motor propio y extensiones multimodelo. No se reduce ningún requisito por dividirlo en hitos.

## Resultado esperado
Un usuario instala SCode, abre un repositorio local, selecciona proveedor/endpoint/modelo, conversa, solicita un cambio, ve las operaciones reales, resuelve permisos, revisa el diff, usa terminal y Git, delega tareas a agentes y recupera la sesión tras cerrar/reabrir. Puede emplear skills originales sin modificarlas cuando las dependencias estén disponibles. CLI y escritorio comparten el mismo núcleo. Las demás superficies tienen sus hitos propios y permanecen en el alcance.

## Estructura propuesta (no creada aún)
Monorepo con Bun y TypeScript estricto; workspaces y lockfile de Bun. CLI autónoma; Desktop opcional como cliente del proceso Bun. Sin dependencias de Claude Code, OpenCode, Hermes, Agent SDK ni otro motor de agentes. Se permiten SDK de transporte oficiales y librerías ordinarias, no un loop agentivo de terceros.
- apps/cli: entrada interactiva y headless, JSON/NDJSON, señales y códigos de salida.
- apps/desktop: Electron main, preload tipado y renderer como cliente opcional del proceso Bun; ninguna lógica de autoridad en renderer.
- packages/contracts: tipos y esquemas JSON versionados, errores, eventos.
- packages/core: turn loop, context builder, session/checkpoint services, scheduler, router y agents.
- packages/providers: adaptadores por protocolo; catálogo, sondas, métricas y cancelación.
- packages/tools: lectura/búsqueda/edición, terminal, Git, web y registro de capacidades.
- packages/storage: SQLite, migraciones, journal de efectos y blobs.
- packages/extensions: skills, hooks, MCP, plugins e instrucciones por ámbito.
- packages/platform: secretos del SO, procesos/PTY, paths y aislamiento por SO.
- tests/fixtures: repos desechables, respuestas sintéticas por protocolo y pruebas de recuperación.
- tests/unit, integration, acceptance: correspondencias F/T/IDs hijos y resultados separados.
- docs de arquitectura existentes: fuente del comportamiento, no se sustituye por este árbol.
No crear paquetes vacíos como evidencia de avance. Extraer componentes cuando exista un consumidor real.

## Arquitectura de ejecución
CLI y GUI -> servicios tipados -> núcleo -> policy engine -> executor/adaptadores -> resultado -> registro durable -> suscriptores. El modelo propone; el host decide permisos y ejecuta. Una sesión debe funcionar sin GUI. Escritorio utiliza IPC con sender validado, contextIsolation, sandbox y nodeIntegration deshabilitada; no exponer ipcRenderer completo. SQLite tiene un dueño de escritura por perfil y transacciones cortas. Si el proceso gráfico y CLI necesitan la misma sesión, definir servicio dueño con conexión local autenticada o exclusión explícita; nunca dos loops escribiendo el mismo turno. No confundir Electron sandbox (renderer) con aislamiento de comandos del usuario.

## Hitos y puertas
| Hito | Entregable demostrable | Requisitos guía | Puerta |
|---|---|---|---|
| H0 | Recon y pruebas de compatibilidad del stack en Windows/WSL, Bun/SQLite/PTY y cliente Electron opcional, versiones y lockfile reproducible | F001–F004, F016, F023, F096 | CLI inicia, DB abre/reabre, PTY ejecuta y termina un comando benigno, paquete arranca en equipo de ensayo; sin llamadas de pago |
| H1 | Núcleo offline real: sesión, turn loop, adaptador determinista de prueba, herramientas read/search/edit, permisos y journal; CLI mínima para probarlo | F006–F010, F026–F031, F041–F042 | fixture: cambio de archivo, denegación sin efecto, diff, reinicio y restore independiente; solo cuenta como prueba de núcleo, no proveedor real |
| H2 | Adaptadores reales y perfiles: comenzar por un protocolo compatible elegido por usuario y uno local; incorporar los demás por contrato | F036–F038, F091–F095, F098–F099, F111–F117 | catálogo o ID manual, tool call estructurada + resultado + continuación con perfil autorizado; 403 no prueba ausencia; sin fallback |
| H3 | Terminal real, Git, búsqueda web pública y ejecución de herramientas con política; contexto y compactación | F007–F013, F032–F035, F039–F044 | cancelación de árbol de procesos, rutas con Unicode, conflictos, reanudación, permisos efectivos, límites de snapshot |
| H4 | Orquestación multiagente y router de skills | F052–F058, F100–F110 | delegación real, IDs y eventos por hijo, worktrees o locks, conflicto y cancelación, perfiles seleccionables, skills intactas; sin fingir ejecución |
| H5 | Compatibilidad de skills, hooks, MCP, plugins y configuración completa | F045–F051, F100–F110 | fixtures por campo y precedencia, recursos/scripts, herramientas y errores; dependencia faltante visible |
| H6 | CLI/TUI completa y escritorio real: proyecto, sesión, composer, cola, selector, diff, permisos, terminal, preview y accesibilidad | F001–F005, F014–F025, F063–F065 | recorrido de extremo a extremo con motor real; screenshots solo evidencia visual, no funcional |
| H7 | IDE, CI, headless, navegador, GitHub/GitLab, revisión, administración local y proveedores restantes | F059–F062, F066–F069, F079–F097 | fixtures por integración, roles y estados de error; test real cuando corresponda |
| H8 | Web, móvil, remoto, coordinación, rutinas, servicios alojados equivalentes propios | F070–F078, F086–F090 y brechas anteriores | identidad y revocación, sincronización, pérdida de conexión, permisos, despliegue propio aprobado y verificado |
| H9 | Instalador, actualización, desinstalación, regresiones y certificación final | todos F001–F117 | 108/108 de referencia y 9/9 propias por separado; todas las variantes y casos hijos exigibles comprobados; no declarar completo mientras falte evidencia |

Los rangos son guías de asignación, no cobertura certificada ni exhaustiva por hito. La matriz original es el inventario vigente. H1 offline es exclusivamente un bloque interno de desarrollo/prueba, nunca primera entrega de producto. H2 conecta proveedores reales. Integrar H0–H7 en lo necesario para la primera entrega funcional definida en SCODE-CLI-ESPECIFICACION.md §9; no postergar skills aprendidas, adjuntos, browser visible ni multiagentes a una entrega reducida. Cada hito admite entregas pequeñas con diff/commit, F/T afectados, comandos de prueba, evidencia y bloqueos. No saltar las responsabilidades de AGENTS.md. Las pruebas se preparan por Codex; la Dot audita estáticamente; Sebastián ejecuta y aporta evidencia. El inicio, uso de cuota, credenciales y servicios externos siguen las autorizaciones vigentes.

## Riesgos verificables antes de construir en grande
1. Compatibilidad Bun.Terminal (ConPTY/openpty; adaptador alternativo solo si necesario), bun:sqlite, binario compilado y cliente Electron opcional: fijar versiones verificadas en paquete real, no solo dev. Evaluar módulos nativos, recursos externos e IPC; no cambiar Bun sin aprobación.
2. Credenciales: port de almacenamiento seguro compartido; en Electron safeStorage asíncrono cuando corresponda, no confundir cifrado con gestor de credenciales ni usar un backend Linux de texto plano como si fuera seguro. CLI/headless debe tener estrategia de SO equivalente o informar limitación.
3. Windows/WSL: host de ejecución explícito, rutas y procesos del mismo host. No trasladar una ruta Windows a Linux por intuición. Job Objects permiten gestionar grupos de procesos pero no son sandbox de archivos/red. Probar terminación de descendientes.
4. Tool calling: contrato por modelo/protocolo; nunca inferir herramientas por nombre o respuesta textual.
5. Efectos externos: Git worktree aísla árbol de trabajo, no permisos de red o sistema; restaurar un archivo no revierte una acción externa. No prometer rollback universal.
6. Paridad con servicios alojados: requerirá infraestructura propia; si no hay equivalente público demostrable, registrar brecha, no ocultarla.
7. Contexto y costo: medir tokens por perfil, reservar espacio de salida y herramientas, compactar con trazabilidad, no truncar mensajes de herramientas de forma inválida. No fijar un modelo universal ni un presupuesto inventado.

## Fuentes de implementación
Documentación pública consultada 2026-12-04; no sustituye las fuentes de la línea base ni demuestra funcionalidad del producto. Ver [investigación técnica](investigacion-implementacion.md) y [contrato operativo del motor](runtime-contract.md).
## Actualización de alcance y dependencias
Aplicar [especificación integral](SCODE-CLI-ESPECIFICACION.md) y [A-01…A-12](AMPLIACIONES-SCODE-CLI.md). H0 valida Bun y empaquetado; H1–H3 construyen ciclo orientado a objetivo, proveedores reales y herramientas; H4–H5 incorporan multiagente, skills automáticas/experienciales, router multimodal y adjuntos; H3/H6/H7 integran browser visible desde CLI, clientes e integraciones. H6 no es prerrequisito de GUI para ejecutar CLI. Primera entrega integrada según §9; H8/H9 y todas las variantes siguen obligatorias. Los bloques internos no equivalen a entregas reducidas. Pruebas y paridad pendientes.

## Correspondencia de áreas de OT-SCODE-002
H0: M01/M02. H1–H3: M02–M09 (adaptadores reales, herramientas, contexto, recuperación). H4–H5: M09–M13 (multiagentes, skills, adjuntos, experiencia). H3/H6/H7: M12/M14 (browser visible, clientes e integraciones). H8/H9: M14 y regresiones de todas las áreas. Es una correspondencia orientativa de dependencias, no permiso de recortar la entrega. La orden general incorpora el informe revisado y las validaciones Bun/ConPTY, persistencia externa y navegador. Mantener entrega integrada §9 y todas las superficies.
