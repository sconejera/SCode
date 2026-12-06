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
