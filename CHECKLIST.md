# Checklist de la orden vigente
Consultar [OT única](INSTRUCCION-GENERAL-CODEX.md) y [AGENTS.md](AGENTS.md). La implementación se ejecuta en una sola sesión sobre main; la auditoría y las pruebas conservan sus responsables.
- [ ] Recuperar motor real y componentes funcionales eliminados; corregir imports y manifiestos.
- [ ] Retirar mecanismos de autorización de herramientas y restricciones no solicitadas, sin pérdida de capacidades.
- [ ] `scode` abre una TUI interactiva real con conversación continua, paleta, modelos, proveedores, sesiones, proyectos, skills y MCP.
- [ ] Build ejecuta todas las herramientas directamente; Plan solo chatea; Orquestador coordina varios subagentes reales para alcanzar un objetivo.
- [ ] Perfiles personalizados y cambios de modelo/agente desde la misma sesión.
- [ ] Conservar conexiones configurables y Bedrock SSO/API Key.
- [ ] Eliminar scripts redundantes que sustituyan la TUI; mantener funciones y automatización existentes.
- [ ] Documentar cambios y hacer commit y push directamente a main. Sin ramas, respaldos, worktrees ni copias.
- [ ] Codex entrega archivos y comandos de prueba; la Dot audita; Sebastián prueba. No acreditar funcionamiento sin evidencia.

- [ ] El motor mantiene el objetivo y ejecuta el ciclo agéntico real hasta alcanzarlo, cancelar o encontrar un impedimento real.
- [ ] Orquestador pregunta al usuario qué modelo asignar a cada subagente y utiliza las elecciones.
- [ ] Ajustes globales y conexiones desde la TUI: API Key, Auth0 o SSO cuando el proveedor lo admita; reutilización entre perfiles/proyectos, sin editar JSON para uso normal.

- [ ] La pantalla inicial de `scode` muestra el título SCODE en arte ASCII sobre el cuadro de conversación, dentro de la misma TUI.
- [ ] `Shift+Tab` cambia el agente/perfil activo sin perder la sesión; `Ctrl+P` abre la paleta buscable y ejecuta el comando seleccionado.
