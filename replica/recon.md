# Reconocimiento funcional de Claude Code

## Línea base
- Referencia documental inicial: documentación pública consultada el 4 de diciembre de 2026. Confirmar y fijar la versión exacta por distribución/superficie antes de cerrar el inventario. Las páginas activas pueden incluir funciones detrás de flags o cambios no presentes en una instalación dada.
- Registrar en cada captura: versión o fecha de la edición alojada, SO, superficie, plan, rol, flags, proveedor/modelo, región si influye y perfil de permisos. Conservar evidencia sin secretos.
- Alcance: todas las superficies y variantes observables de la referencia fijada, incluidas CLI, GUI, IDE, escritorio, remoto, web, móvil, ejecución no interactiva, CI y administración. Ninguna ausencia puede aprobarse porque una función quede fuera de Windows. Windows es la primera entrega, no un recorte del alcance.
- Variaciones de texto y calidad asociadas al modelo no son pruebas de igualdad. Comparar contratos, estado, opciones, permisos y efectos verificables. La elección de API/modelo es una extensión explícita.

## Fuentes
- [Índice completo](https://code.claude.com/docs/llms.txt) y [changelog](https://code.claude.com/docs/en/changelog): descubrir superficies, comandos, opciones, versiones y cambios.
- [Conceptos y extensiones](https://code.claude.com/docs/en/features-overview), [plataformas](https://code.claude.com/docs/en/platforms), [referencia CLI](https://code.claude.com/docs/en/cli-reference), [checkpointing](https://code.claude.com/docs/en/checkpointing): observaciones iniciales, no resultados de runtime.
- [Replica Recon](https://github.com/Jakeschincariol/replica-skill/blob/main/replica-recon/SKILL.md): metodología de caja negra. Usar fuentes públicas y, si corresponde, una cuenta propia y autorizada donde sus condiciones lo permitan. Sin descompilar, copiar código o reproducir endpoints privados.
- La matriz enlaza una sección oficial por fila. Esos enlaces orientan el reconocimiento; no equivalen a una observación registrada.

## Mapa inicial de superficies
| ID | Superficie | Entrada y objetos a observar |
|---|---|---|
| S01 | CLI/TUI | Selección de proyecto, entrada, comandos, estado, teclado, terminal |
| S02 | Sesiones y checkpoints | Listar, reanudar, ramificar, restaurar archivos o conversación |
| S03 | Ajustes y permisos | Plan, reglas, confianza, aprobaciones, perfiles, errores |
| S04 | Extensibilidad | Skills, plugins, hooks, MCP, agents, catálogo, diagnósticos |
| S05 | Escritorio | Proyectos, sesión, terminal, preview, diff, revisión |
| S06 | Editores | Integraciones VS Code y JetBrains, selección, edición y plan |
| S07 | Web y móvil | Entornos, tareas, progreso, compartir, sincronización y control |
| S08 | CI/API | Headless, contratos, eventos, códigos de salida y autenticación |
| S09 | Integraciones | PR, Slack, navegador, computador y simuladores según plataforma |
| S10 | Administración | Roles, políticas, entornos, telemetría, uso y costos |

Flujo principal: elegir proveedor → abrir proyecto desechable → pedir cambio → revisar permiso y diff → ejecutar pruebas → cerrar y reanudar → restaurar archivos sin perder el diálogo. Variantes: denegar una acción; cancelar; suministrar credenciales inválidas; usar un modelo sin herramientas; cambiar proveedor entre turnos; configurar skill + hook + MCP de prueba.

## Cierre por superficie
1. Cruzar índice, changelog, ayuda visible, menús, parámetros y estados. Descomponer filas agrupadas hasta una fila por comportamiento verificable. Registrar IDs de fuente, matriz, ensayo y captura.
2. Sebastián ejecuta las pruebas del original con un repo desechable sin datos reales: árbol inicial, entradas idénticas, opciones, efectos, estado persistente, eventos, errores y recuperación. Distinguir lo observado de lo inferido.
3. Guardar capturas despersonalizadas en `replica/screens/` y anexar registros de estado, salida y entorno. No se incluyen capturas en esta entrega porque no se ejecutó el producto de referencia.
4. Si algo no es accesible, documentar qué plan/permiso/plataforma falta. Marcarlo abierto; no quitarlo del denominador. No diseñar una brecha como cerrada por suposición.
