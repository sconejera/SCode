# Contratos técnicos de SCode

Decisión de arquitectura para implementación, no inventario de dependencias ya instaladas. El alcance de paridad no se reduce al primer hito.

| Capa | Elección |
|---|---|
| Núcleo | TypeScript estricto sobre Node.js 24 LTS; módulos de dominio sin Electron, proveedor ni transporte como dependencia |
| CLI | Comandos Node; salida humana y NDJSON versionado, stderr para diagnóstico |
| Escritorio Windows | Electron; proceso principal con servicios, renderer sin acceso directo a Node, preload con API IPC tipada y mínima |
| Terminal | xterm.js para renderizado y node-pty como adaptador; PowerShell en Windows y shell compatible en Linux/WSL |
| Datos | SQLite mediante node:sqlite, archivo por perfil; transacciones, WAL y migraciones numeradas |
| Secretos | Referencias opacas, almacén de credenciales del SO; nunca en eventos, argumentos registrados ni base de datos |
| Empaquetado | electron-builder/NSIS para Windows x64; fijar dependencias y publicar checksums en la etapa de distribución |

Referencias técnicas: [SQLite](https://nodejs.org/api/sqlite.html), [IPC de Electron](https://www.electronjs.org/docs/latest/tutorial/ipc), [node-pty](https://github.com/microsoft/node-pty). Verificar resolución de SQLite y ABI de PTY con el Node integrado en la versión de Electron elegida antes de congelar el instalador; un fallo queda como bloqueo, no justifica sustituir el núcleo.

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
