# SCode Desktop

Cliente opcional en Electron. La ventana se comunica con el ejecutable de SCode mediante comandos acotados y eventos NDJSON. Reutiliza la base SQLite y los perfiles del CLI. El renderer carga recursos propios de `scode://desktop`, con aislamiento de contexto, sandbox y una API IPC limitada.

## Preparación

Compila el CLI con `bun run build:cli`, coloca el binario en `PATH` o configura `SCODE_EXECUTABLE` con su ruta absoluta. Abre el cliente con un Electron disponible localmente.

```text
electron apps/desktop/main.cjs
```

`SCODE_DATA_DIR` permite seleccionar el mismo directorio de datos usado por el CLI. El workspace inicial es el directorio actual salvo que se configure `SCODE_WORKSPACE`. Los perfiles y credenciales se configuran con `scode profile`.

## Validación pendiente

- **F063/T063 y A-11.** Abre un workspace con un perfil autorizado. Envía un objetivo, observa la salida incremental y termina un turno. Verifica la misma sesión con `scode session list --workspace <ruta>` y reanúdala desde Desktop. Comprueba que un turno concurrente sobre la misma sesión se rechaza. Ramifica la conversación y prepara la restauración de un archivo desde un checkpoint, luego confirma el aviso y verifica un caso con conflicto.
- **F064/T064.** Autoriza explícitamente una herramienta de Git y comprueba que el resultado llega como evento. Repite con terminal y navegador visible por separado. Abre la vista de una captura y comprueba que se rechaza si cambian sus bytes. Comprueba cancelación y cierre de ventana mientras el motor está activo, incluido Windows.
- **A-07.** Selecciona un archivo del workspace y comprueba que la selección exterior se rechaza. Con un perfil autorizado de visión, inicia un turno con un adjunto y autorización explícita de transferencia. Repite con transferencia deshabilitada y confirma el rechazo cuando se requiere enviar el medio.
- Los permisos de Desktop se eligen por herramienta antes de iniciar el turno. Quedan pendientes la validación del empaquetado Electron, el preview integrado de la app bajo prueba y el simulador iOS.
