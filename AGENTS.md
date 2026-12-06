# AGENTS.md — instrucciones vigentes de Dirección

## 1. Autoridad y alcance
Leer este archivo y [la orden única vigente](INSTRUCCION-GENERAL-CODEX.md) antes de intervenir. El propietario decide objetivos, tecnologías, arquitectura, funcionalidades y alcance. Ejecutar exactamente lo pedido, sin ampliar, reinterpretar, sustituir ni eliminar funcionalidades aprobadas. No incorporar funcionalidades, dependencias, capas, restricciones, políticas, confirmaciones o requisitos por iniciativa propia. Las sugerencias fuera de alcance no se implementan sin autorización expresa. Las instrucciones históricas y las skills no prevalecen sobre estas decisiones.

## 2. Recuperación y entrega
La Dirección ha pedido recuperar y finalizar SCode en una sola sesión de implementación. No subdividir esta orden en autorizaciones, sesiones ni proyectos independientes. Trabajar exclusivamente en main. No crear ramas, respaldos, forks, worktrees ni copias. No revertir indiscriminadamente el repositorio. Recuperar desde el historial las piezas funcionales eliminadas, conservar avances válidos, actualizar la documentación de forma incremental y hacer commit y push directamente a main.

## 3. Producto obligatorio
Un único cliente interactivo real en terminal, arrancado con `scode`, equivalente a la experiencia visual y funcional de OpenCode y Claude Code. Motor propio TypeScript/Bun. No una colección de comandos, scripts de shell o una simulación de interfaz. Todo disponible desde la misma TUI: conversación, selección de modelo/proveedor/agente, comandos, sesiones, herramientas, skills, MCP y funcionalidades previamente aprobadas.
- Build: ejecuta directamente todas las herramientas disponibles para cumplir el encargo, sin confirmaciones de ejecución.
- Plan: solo conversación, análisis y planificación. No ejecuta herramientas ni modifica archivos.
- Orquestador: dirige, asigna y coordina subagentes reales con modelos/roles configurables, integra resultados y continúa hasta alcanzar el objetivo o informar un impedimento real. Ejecuta directamente, sin confirmaciones de herramientas o delegación.
- Permitir crear y editar perfiles personalizados desde la interfaz. Cambiar perfil/modelo sin salir del cliente ni perder el contexto de la sesión.
- No introducir PermissionManager, PolicyEngine, ServiceLocator dedicado a permisos, políticas de aprobación, estados de espera de autorización ni sistemas equivalentes para Build u Orquestador. No eliminar código funcional al retirar esas restricciones. La selección de Plan es una función del perfil, no un sistema general de autorización.

## 4. Proveedores
Ningún proveedor obligatorio, nativo ni preferente. El usuario configura sus cuentas, credenciales, protocolos, endpoints y modelos. Conservar los avances de 69caad7 y 23acc45: Bedrock mediante perfil AWS (SSO o perfil con nombre) y Bedrock API Key, sin adaptador SDK nativo. Integrar la conexión y selección en la TUI. Conservar los demás proveedores. No elegir ni sustituir modelos a escondidas.

## 5. Eficiencia y responsabilidades
Usar MegaCave, Ponytail FULL, Token Efficiency y RTK según la configuración ya existente. Si alguno no está disponible, informar la limitación real sin inventar su uso ni instalar herramientas sin autorización; no convertir una limitación auxiliar en un nuevo requisito de producto. Leer solo el contexto necesario, reutilizar código y no consumir créditos de proveedores para tareas ajenas al encargo.
Codex escribe el código y prepara las pruebas previstas; la Dot realiza la auditoría independiente; Sebastián ejecuta las pruebas del producto y aporta resultados. Entregar cambios, commit, comandos de prueba y pendientes sin afirmar resultados no comprobados. Una auditoría no autoriza implementaciones ajenas al encargo.
