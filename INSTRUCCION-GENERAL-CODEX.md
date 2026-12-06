# OT-SCODE — Recuperación y finalización en una sola sesión

Repositorio: https://github.com/sconejera/SCode · Rama única: main.
Decisión vigente del propietario: 6 de diciembre de 2026. Esta orden sustituye cualquier instrucción de implementación anterior incompatible. Aplicar [AGENTS.md](AGENTS.md). No crear otro plan de trabajo en sustitución de esta orden.

## Objetivo
Recuperar y finalizar SCode como una aplicación interactiva real, funcional y unificada desde la terminal, equivalente a la experiencia de OpenCode y Claude Code, con motor propio TypeScript/Bun y proveedores configurables. Un único comando de inicio: `scode`. Una sola sesión de implementación de Codex, sin detenerse para pedir aprobaciones intermedias de ejecución ni dividir el encargo en nuevas órdenes.

## Recuperar el motor existente
Revisar HEAD y el historial. Referencia de recuperación: 54e457dba1520262cb04bca5c6f4f5353ac6a54d. Regresión introducida en 16b8440 y estado revisado fc5be03. Recuperar selectivamente el código funcional de apps/cli/src/developer.ts, packages/core/src/journal.ts, delegation.ts y demás piezas necesarias para el motor, los registros de herramientas y los flujos existentes. Revisar el backup de developer.ts solo como fuente de recuperación si aporta cambios útiles. Corregir imports, exports, manifiestos y pruebas obsoletas. No resetear toda la rama, no perder avances válidos, no restaurar las capas restrictivas por arrastre. No aceptar el placeholder de developer.ts ni una CLI que imprime ayuda como implementación funcional.
Conservar las capacidades existentes: ciclo de objetivos, sesiones, contexto, compactación, streaming, ejecución de herramientas, terminal/PTY, Git, web, navegador visible, adjuntos, skills, MCP, memoria, multiagentes y proveedores. Conservar las integraciones existentes sin convertirlas en clientes necesarios para usar SCode.

## TUI real: referencia OpenCode/Claude Code
Al ejecutar `scode` sin argumentos abrir directamente la TUI, en el directorio de trabajo actual. La interfaz, no comandos externos, es el punto de acceso habitual a las funcionalidades. Mantener los comandos headless existentes cuando sean útiles, sin presentarlos como sustituto de la TUI.
Pantalla de inicio de terminal a pantalla completa, composer de conversación, indicación del perfil y modelo seleccionados, respuesta en streaming, actividad de herramientas/subagentes, sesiones y contexto. El usuario escribe en lenguaje natural y continúa conversando; cambia perfil o modelo dentro de la misma sesión sin reiniciar el cliente. El cliente debe disponer de paleta de comandos buscable como la referencia de OpenCode; navegación por teclado y selección de agentes/modelos. Mantener el aspecto sencillo de las capturas proporcionadas: fondo oscuro de terminal, entrada central y menús superpuestos, no una aplicación web obligatoria.
Integrar desde la TUI las funciones aprobadas de conexión de proveedores (/connect), selección de modelo y agente, sesiones nuevas/existentes, workspaces, skills, MCP, ajustes, cola de prompts, editor y visor de diff, información de uso/contexto, plugins/integraciones y demás acciones existentes. Las capturas de la paleta son referencia de interacción, no autorización para agregar servicios o requisitos ajenos. No simular comandos ni mostrar botones que no hagan nada.
Eliminar scripts redundantes que intentan sustituir el cliente (scode-start, scode-tui, scode-build y run-scode cuando no tengan utilidad independiente). No eliminar los módulos funcionales del motor por el hecho de que sean internos.

## Tres perfiles iniciales y perfiles personalizados
1. Build: recibe una instrucción y trabaja directamente con todas las herramientas disponibles (archivos, terminal, Git, web, MCP, etc.). Sin solicitar confirmaciones por cada operación.
2. Plan: solo chatea, analiza y planifica; no llama herramientas ni realiza acciones sobre el sistema. La selección del perfil es suficiente para definir este comportamiento.
3. Orquestador: coordina varios subagentes reales para cumplir un objetivo; asigna roles y modelos elegidos por el usuario, distribuye tareas, recibe resultados, integra avances, revisa el progreso y continúa hasta terminar el objetivo o informar un impedimento real. Sin pedir permiso para delegar ni ejecutar cada herramienta. Conservar el contrato de comunicación, estado y contexto multiagente útil, sin políticas o límites artificiales no solicitados.
El usuario puede agregar y configurar perfiles y subagentes propios, sus modelos, instrucciones y herramientas. No imponer proveedores, roles o modelos adicionales.

## Proveedores y modelos
Conservar adaptadores y conexiones existentes, selección de endpoint, protocolo, autenticación, catálogo o ID manual. Integrar su configuración en el mismo cliente. Bedrock por perfil AWS (SSO o perfil con nombre) y Bedrock API Key; recuperar los avances de 69caad7 y 23acc45 si es necesario. Ningún proveedor nativo, obligatorio o preferente. No volver a incorporar el SDK/adaptador de inferencia nativo eliminado. No sustituir modelos ni cuentas automáticamente. Mantener el modelo principal y los de subagentes configurables.

## Retirar restricciones no solicitadas
Retirar PermissionManager, SharedPermissionManager, PolicyEngine y sistemas equivalentes de aprobación general de herramientas, incluido código residual en engine, herramientas, server/UI y pruebas de confirmaciones. No reemplazarlos por otros mecanismos que impidan ejecutar Build u Orquestador. Eliminar esperas de autorización, confirmaciones de herramientas/delegación y límites artificiales de ejecución no solicitados. Mantener manejo real de errores, cancelación y coherencia de llamadas estructuradas, sin convertirlos en sistemas de permisos. Conservar el resto de funcionalidades.

## Repositorio y ejecución
Solo main. Sin ramas adicionales, respaldos, forks, worktrees, copias ni repositorios paralelos. No pull requests ni force push. Recuperar desde Git directamente sobre main; preservar el trabajo válido. Hacer commits y push a main en esta misma sesión. No crear módulos, dependencias, configuraciones, requisitos o funcionalidades adicionales sin aprobación. Cumplir el protocolo de AGENTS.md. Utilizar las skills de eficiencia existentes. No consumir créditos de modelos externos para tareas ajenas al encargo.
Codex prepara las pruebas y entrega comandos de ejecución; la Dot audita y Sebastián prueba conforme a AGENTS.md. Documentar en la bitácora cambios reales y estado pendiente, sin sobrescribir la historia ni declarar éxito sin evidencia.

## Aceptación
- `scode` abre el cliente interactivo real, no ayuda ni menú Bash.
- Desde la misma interfaz se configura proveedor/modelo, se seleccionan Build, Plan u Orquestador, se crean perfiles personalizados y se conservan sesiones.
- Build ejecuta directamente; Plan solo conversa; Orquestador delega a varios subagentes reales y converge en el objetivo.
- El usuario no recibe confirmaciones repetitivas de ejecución.
- Motor recuperado, sin placeholders ni imports a módulos eliminados; capacidades existentes integradas y accesibles.
- Bedrock SSO/API Key y demás proveedores preservados.
- Una rama main y entrega de la implementación en una sesión. No cerrar la aceptación funcional hasta que las pruebas del propietario aporten evidencia.
