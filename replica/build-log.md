# Plan y bitácora

1. **Recon:** congelar versión por superficie y cerrar inventario atomizado. Guardar referencias y casos con datos de prueba.
2. **Arquitectura y diseño:** aprobar interfaces del motor y contratos comparables; especificar componentes y estados reales.
3. **Flujo vertical:** credenciales → repo → herramienta → diff → pruebas → reanudar → restauración independiente.
4. **Cobertura local:** CLI y Windows, configuración, permisos, contexto, Git, extensiones, modos y flujos de recuperación.
5. **Cobertura restante:** IDE, CI, remoto, web, móvil, administración e integraciones. Las funciones alojadas requieren equivalentes en infraestructura propia si no hay una interfaz pública apta. Si no existe equivalente demostrable, registrar la brecha.
6. **Auditoría de la Dot y pruebas de Sebastián:** repetir los casos de la referencia por plataforma, plan y capacidades de modelo; entregar evidencia y pendientes, sin publicar ni activar servicios externos por defecto.

**En cada hito:** Codex escribe con MegaCave, RTK, Ponytail FULL y Token Efficiency. Luego la Dot audita sin Codex y Sebastián ejecuta las pruebas. No cerrar hasta contar con ambos resultados. Ver [AGENTS.md](../AGENTS.md).

Primera entrada: paquete documental preparado. Aplicación no iniciada. Sin cambios en la instalación de Claude Code, OpenCode o Codex.

## Orden de trabajo actualizado

El orden y los puntos de control están en [CHECKLIST.md](../CHECKLIST.md). Los requisitos desglosados de skills y detección por modelo son obligatorios antes del cierre. RTK 1.3.0 y la configuración global del hook Bash se verificaron en Windows sin iniciar Codex; ver fase 0 del checklist.

## 2026-12-04 — Consolidación documental SCode CLI
Decisiones del propietario: Bun, CLI-first, motor propio orientado a objetivos y ciclo equivalente a Claude Code, multimodelo, skills automáticas/experienciales, adjuntos y navegador visible. Se añaden especificación con diagramas, ampliaciones y orden general para envío posterior. Se armonizan contratos y cola sin modificar matrices ni evidencias. No se ha escrito código de producto, iniciado Codex, ejecutado pruebas ni llamado APIs de modelos. Compatibilidad Bun y verificación comparativa detallada pendientes.

## 2026-12-04 — Revisión del informe final y OT-SCODE-002
Se contrasta el informe de investigación profunda con decisiones vigentes y documentación primaria. Se integran M01–M14 en la instrucción general; se corrigen propuestas incompatibles (Bun obligatorio, scode, ConPTY nativo a validar primero, Plan/Act opcional, browser visible obligatorio, Ponytail FULL). Se precisan persistencia externa, checkpoints y pruebas multiplataforma sin cambiar F/T históricos. El informe no aportó evidencia de pruebas ni commits comparativos; quedan pendientes. Sin inicio Codex, código de producto, pruebas ni APIs de modelos.

## 2026-12-04 — OT-SCODE-002 H0: CLI, SQLite y procesos

Sebastián autorizó expresamente el inicio y el uso de cuota. Se cargaron MegaCave, Ponytail FULL y Token Efficiency. Se verificó RTK 1.3.0 en PowerShell mediante su ruta WinGet. Bun 1.4.5 se obtuvo como binario oficial temporal y generó `bun.lock`. TypeScript 5.9.3 (Apache-2.0) y `@types/bun` 1.4.5 (MIT) son dependencias de desarrollo. No se configuraron credenciales ni se hicieron llamadas a proveedores de modelos. [Bun 1.4.5](https://bun.com/blog/bun-v1.4.5)

- `apps/cli`: entrada `scode`, ayuda, versión, diagnóstico de SQLite/PTY, registro de workspace y salida text/JSON/NDJSON. Éxito `0`, argumento inválido `2`, error operativo `1`, SIGINT `130` y SIGTERM `143` cuando el SO entrega la señal al proceso. El binario deshabilita la carga implícita de `.env` y `bunfig.toml` del directorio visitado.
- `packages/storage`: persistencia de workspaces en `state.sqlite` fuera del binario, migración transaccional, WAL, claves foráneas y rechazo de versiones futuras. `packages/platform`: directorios de datos por SO, procesos con pipes limitados y terminal Bun nativo. La cancelación usa grupo POSIX o `taskkill /T /F` en Windows. Estos mecanismos requieren comprobar el resultado por plataforma. Un grupo POSIX admite procesos que se desligan y `taskkill` depende de un padre identificable. No se considera aislamiento.
- `tests/h0.test.ts`, `tests/fixtures/process.ts` y `tests/acceptance/h0-package.ts`: casos reproducibles para el propietario. Los IDs históricos conservan sus estados.

Comprobaciones de preparación realizadas por Codex en Windows x64: lockfile congelado sin cambios, `bun run typecheck` correcto y `bun run build:cli` generó `dist/scode.exe` con SHA-256 `894BF13C096EFA0193265A6C8EB2155EF24EFADCB649CF6617F19B7DCBA5FB2B`. Ejecución de SCode, pruebas y auditoría independiente pendientes.

| Caso de este bloque | Trazabilidad | Evidencia esperada |
|---|---|---|
| H0-CLI / H0-SQL | F002/T002, F004/T004, F023.1–4/T023, F096/T096, A-03 | Ayuda, versión, argumento rechazado por stderr, JSON/NDJSON, workspace Unicode y la misma identidad al reabrir. WAL y no degradar una base futura. |
| H0-PIPE / H0-PTY / H0-TREE | F009/T009, F016/T016, A-03, RC-05 | stdin, stdout/stderr, código de error, límite de salida y timeout. PTY con VT, tamaño y Ctrl+C. Observar que el descendiente de ensayo terminó y que la cancelación no afectó a procesos ajenos. |
| H0-PACKAGE | F001/T001, F002/T002, F004/T004, A-03, A-11, RC-15 | Ejecutar el binario nativo con el repo ausente, sin Bun, Node ni Desktop disponibles para el hijo, con SQLite externo y prueba PTY real desde `doctor`. A-11 todavía requiere el cliente de escritorio y la exclusión del turno. |

### Ejecución por Sebastián después de la auditoría de La Dot

En Windows PowerShell y CMD, en WSL con un Bun de Linux, en Linux nativo y en macOS, ejecutar desde el checkout con Bun 1.4.5:

```text
bun --version
bun install --frozen-lockfile --ignore-scripts
bun run typecheck
bun run test:h0
bun run build:cli
bun tests/acceptance/h0-package.ts dist/scode
```

En Windows, usar `dist/scode.exe` en el último comando. Compilar para cada host, registrar versión/build del SO, arquitectura y SHA-256 del binario. Resultados de Windows y WSL se registran por separado.

En un equipo limpio de cada plataforma, copiar solo `scode` o `scode.exe` a un directorio en `PATH`, situarse en un directorio de ensayo sin el código fuente y verificar `scode --version`. Ejecutar dos veces `scode workspace open . --data-dir ./estado-h0 --format json` y comprobar el mismo `id`. Ejecutar `scode doctor --terminal --data-dir ./estado-h0 --format ndjson` y conservar `healthy: true`, `standalone: true`, WAL, claves foráneas activas y el resultado PTY. Registrar requisitos del SO y la configuración del equipo. En la referencia CLI v2.1.337, registrar `claude --version`, ayuda, argumentos y terminal conforme a T001/T002/T004/T009/T016/T023/T096. `doctor`, el esquema local y el diagnóstico del binario se comparan con sus contratos propios. Los casos de autenticación de F003/T003 quedan en el bloque de perfiles.

**Puerta:** auditoría independiente y ejecución por plataforma pendientes. Aún se debe comprobar el alcance real de la terminación de procesos en Windows y POSIX, la compilación/ejecución en equipos limpios y la compatibilidad con el futuro cliente Desktop. Este bloque incorpora infraestructura de M01 y una salida diagnóstica versionada de M02. H1–H9 y la entrega integrada permanecen abiertos.

## 2026-12-05 — OT-SCODE-002 H0: corrección de hallazgos de `e1fec28`

Sebastián autorizó corregir los cuatro hallazgos de la auditoría independiente. Se verificó RTK 1.3.0 en PowerShell y se trabajó con MegaCave, Ponytail FULL y Token Efficiency. Bun permanece fijado en 1.4.5. El diff no incorpora dependencias ni cambios en las matrices.

| Hallazgo | Corrección y criterio preparado |
|---|---|
| H0-001 | Un supervisor común acota la confirmación de salida a 750 ms desde la solicitud de terminación. Si no recibe confirmación devuelve `exitCode: null` y `termination: "failed"`, cancela las lecturas y libera referencias del bucle. El drenaje tras salida tiene un margen de hasta 750 ms sujeto al timeout de la operación. |
| H0-002 | En POSIX se solicita la terminación del grupo aunque su líder haya salido. En Windows un lanzador Bun se asigna a un Job Object privado con `KILL_ON_JOB_CLOSE` mediante `bun:ffi` antes de iniciar el programa. El trabajo se cierra también al salir el lanzador tras la salida temprana del programa. Si falla la configuración del Job Object, el programa no se inicia. |
| H0-003 | `doctor --terminal` requiere código `0`, marcador, `outputDrained: true` y ausencia de interrupción. La salida humana distingue marcador y fin del flujo. La aceptación del binario comprueba el drenaje real. |
| H0-004 | Casos preparados para rechazo de terminación o falta de confirmación, cancelación tras observar la salida del líder, huérfanos con y sin pipes retenidos, y cierre de salida incompleto aun con código `0` y marcador. |

Trazabilidad: F009/T009, F016/T016, F023.4/T023, F096/T096, A-03, RC-05 y RC-15. En POSIX el grupo cubre a los descendientes que permanecen en él. La asignación a Job Objects anidados y el comportamiento de `bun:ffi` y ConPTY en el binario Windows requieren evidencia de ejecución. [Bun Spawn](https://bun.com/docs/runtime/child-process), [Bun FFI](https://bun.com/docs/runtime/ffi), [Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)

Preparación comprobada por Codex: `bun run typecheck` y `bun run build:cli` correctos en Windows x64. SHA-256 de `dist/scode.exe`: `E4264A53BE73F0C0E01FC7B8BE8E50C652A78FCD5AF5C40F4D3AC04442FE2CAE`. Pruebas del producto pendientes de Sebastián.

**Puerta:** La Dot debe auditar este diff antes de que Sebastián ejecute `bun run test:h0`, `bun run build:cli` y `bun tests/acceptance/h0-package.ts dist/scode.exe` en Windows. Usar `dist/scode` en WSL, Linux y macOS. Registrar los campos de resultado y el caso de descendientes por plataforma. H0 permanece abierto.

## 2026-12-05 — H1: contratos y núcleo durable

Sebastián autorizó la ejecución continua de H0–H9. La implementación de los bloques siguientes no espera aprobaciones intermedias. La Dot audita la implementación integral y Sebastián ejecuta las pruebas después de la auditoría.

Se agregó el diario SQLite v2 y el ciclo agéntico propio. Los turnos usan concesiones renovables, exclusión por sesión y revisiones. Se registran las propuestas antes del permiso, la intención antes de ejecutar y el resultado correlacionado. La recuperación conserva los efectos desconocidos y bloquea la reanudación hasta su conciliación. Cierre mediante evidencia, límites y compactación por grupos de mensajes. Pruebas preparadas con adaptador sintético en `tests/engine.test.ts` para F006/T006, F026–F034/T026–T034, F041/T041, A-01, A-02, A-10 y RC-01/02/04/06/12/14. Ejecutar `bun test tests/engine.test.ts` después de la auditoría.

## 2026-12-05 — H2: perfiles y adaptadores

Adaptadores HTTP reales para OpenAI Chat Completions, OpenAI Responses, NVIDIA NIM compatible, Anthropic Messages, Gemini y Ollama. Conservan las llamadas estructuradas y sus resultados por protocolo. Se añadieron catálogo o ID manual, sonda explícita, expiración de evidencia al variar el perfil, selección por capacidad autorizada y custodia mediante referencias a entorno o `Bun.secrets`. `bun test tests/providers.test.ts` queda preparado para F036, F091–F095, F098–F099, F111–F117, A-04 y RC-09/11. No se consultaron modelos, cuentas ni APIs de pago. Quedan protocolos específicos del inventario por incorporar, entre ellos Bedrock, Vertex e Interactions.
