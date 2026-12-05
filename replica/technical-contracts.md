# Contratos técnicos de SCode

Decisión de arquitectura para implementación, no inventario de dependencias ya instaladas. El alcance de paridad no se reduce al primer hito.

| Capa | Elección |
|---|---|
| Núcleo | TypeScript estricto sobre Bun; módulos de dominio sin Electron, proveedor ni transporte como dependencia |
| CLI | Comandos Bun y binario compilado; salida humana y NDJSON versionado, stderr para diagnóstico |
| Escritorio Windows | Electron opcional como cliente de proceso Bun; renderer sin acceso directo a Node, preload con API IPC tipada y mínima |
| Terminal | xterm.js para renderizado Desktop y Bun.Terminal/ConPTY nativo como primera opción a validar; node-pty u otro adaptador compatible solo si se demuestra necesidad; PowerShell en Windows y shell compatible en Linux/WSL |
| Datos | SQLite mediante bun:sqlite, archivo por perfil; transacciones, WAL y migraciones numeradas |
| Secretos | Referencias opacas, almacén de credenciales del SO; nunca en eventos, argumentos registrados ni base de datos |
| Empaquetado | bun build --compile para CLI; electron-builder/NSIS como propuesta para Desktop Windows x64; fijar dependencias y publicar checksums en la etapa de distribución |

Referencias técnicas: [SQLite Bun](https://bun.com/docs/api/sqlite), [IPC de Electron](https://www.electronjs.org/docs/latest/tutorial/ipc), [node-pty](https://github.com/microsoft/node-pty). Verificar bun:sqlite, PTY y módulos nativos en Bun y binario compilado; Electron opcional conecta al proceso Bun, no aloja el motor. Un fallo queda como bloqueo, no justifica sustituir Bun.

## Interfaces y persistencia

- Session: sessionId, workspaceId, parentSessionId opcional, title, revision. Acciones: crear, listar, reanudar, ramificar, exportar; no se modifica la rama de origen al ramificar.
- Turn: turnId, sessionId, profileId, state y revision. Secuencia normal: queued → running → waiting_permission (cuando corresponda) → running → completed. Estados terminales adicionales: cancelled, failed, interrupted. Transiciones válidas y causa se registran en la misma transacción. Reanudar desde el último punto durable; no repetir efectos cuyo estado sea desconocido.
- Event: schemaVersion, workspaceId, sessionId, turnId, sequence monotónica por sesión, type, requestId y payload saneado. Suscripción con cursor afterSequence; reentrega posible, deduplicación por sesión+secuencia; eventos ordenados.
- IPC v1: session.create/list/resume, turn.submit/cancel, permission.resolve, checkpoint.list/restore y events.subscribe. Validar estructura, tamaño, remitente y pertenencia a workspace. El renderer declara intención; el proceso dueño aplica permisos. Errores estables: INVALID_ARGUMENT, NOT_FOUND, PERMISSION_DENIED, REVISION_CONFLICT, CANCELLED, PROVIDER_UNAVAILABLE, INDETERMINATE.
- Permiso: solicitud ligada a workspace, sesión, herramienta y parámetros; permitir solo ese alcance, denegar sin ejecutar. La UI muestra la decisión efectiva antes del efecto. No tomar una respuesta del modelo como autorización del sistema.
- Checkpoint: manifiesto de rutas, versiones previas, huellas y cursor de conversación. Modos files, conversation y both. Comparar versión actual antes de tocar archivos, preservar cambios no relacionados, detectar conflictos y no repetir operaciones ambiguas. Una restauración de conversación no toca el árbol.
- Datos: tablas workspace, provider_profile, session, turn, event, tool_call, permission_decision, checkpoint y checkpoint_file; claves foráneas, índices por sesión/revisión y por cursor; guardar relación entre llamada estructurada y resultado del proveedor. La sonda de proveedor usa los estados y pruebas de model-capabilities.md, nunca una credencial real en fixtures.

Orden de dependencias: contratos y fixture offline → sesión/permisos/checkpoints → adaptadores y sonda de herramientas → skills/integraciones → clientes. El hito integrado debe probar todo el flujo, pero sus componentes se pueden implementar y auditar por separado. Ningún documento certifica un build ni una prueba.

## Semántica de runtime

Los estados normativos del turno son los del [contrato operativo](runtime-contract.md): queued, running, waiting_permission, completed, failed, cancelled, interrupted. El estado preparado/activo/error en arquitectura.md es descriptivo. La reanudación conserva el cursor durable y distingue efecto desconocido de error sin efecto. Ver también contratos de adaptadores en [investigación de implementación](investigacion-implementacion.md).

## Extensiones vigentes
Aplicar [especificación integral](SCODE-CLI-ESPECIFICACION.md) para ciclo de objetivos, ModelRouter, SkillRegistry/ExperienceEngine, AttachmentService, BrowserService y clientes independientes. Interfaces son responsabilidades, no obligación de crear paquetes vacíos. Persistir objetivo, criterios, evidencia, resultado de objetivo, capacidades por modalidad, adjuntos, procedencia/versiones de skills y eventos de browser; permisos y secretos según contratos existentes. No confundir TurnState con resultado de objetivo.

## Precisiones de investigación profunda
[Bun 1.3.14](https://bun.com/blog/release-notes/bun-v1.3.14) añadió ConPTY Windows; [Spawn](https://bun.com/docs/runtime/child-process) distingue PTY POSIX y Windows. Probar resize, salida VT, entrada, cierre, exit y cancelación de descendientes por separado. Usar pipes para comandos no interactivos cuando corresponda. [SQLite loader](https://bun.com/docs/bundler/loaders) permite incrustar DB de recursos; el estado mutable debe residir en archivo de datos externo. [Compatibilidad de compilación](https://bun.com/docs/compiler/compatibility): probar sin árbol fuente. [Playwright browsers](https://playwright.dev/docs/browsers): distribución explícita de Chromium completo para modo visible, no solo headless shell. Compatibilidad de Playwright/Bun compilado y WSL gráfico sigue pendiente. La orden OT-SCODE-002 conserva Bun obligatorio y módulos M01–M14.
