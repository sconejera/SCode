# Orquestación multiagente | F052–F055

**Decisión vigente de Dirección — 2026-12-06:** [OT única de recuperación y finalización](../INSTRUCCION-GENERAL-CODEX.md) y [AGENTS.md](../AGENTS.md) prevalecen sobre cualquier requisito previo incompatible. Una TUI real desde `scode`, tres perfiles iniciales (Build ejecuta todas las herramientas, Plan solo conversación, Orquestador dirige y delega para alcanzar objetivos), perfiles personalizados, ejecución directa sin autorizaciones repetitivas, una sesión de implementación y exclusivamente `main`. No crear ramas, respaldos ni worktrees; no imponer políticas de permisos. Las matrices históricas conservan sus IDs como antecedente, no reintroducen restricciones.

Orquestador dirige varios subagentes reales para alcanzar el objetivo del usuario. Cada delegación conserva taskId, parentTurnId, agentId, objetivo, rol, modelo/perfil explícito, contexto, herramientas y resultado. El usuario selecciona y configura los perfiles; no sustituir modelos ocultamente.

Delegación directa sin aprobaciones, sistemas de permisos, cupos o límites artificiales no solicitados. Estados: queued, running, completed, failed, cancelled, interrupted. Conservar dependencias, paralelismo real, comunicación, cancelación, progreso y resultados. Coordinar las escrituras concurrentes en el mismo proyecto y main, sin ramas, worktrees ni copias. Integrar resultados y continuar hasta cumplir el objetivo o informar un impedimento real; no cerrar el padre dejando trabajo requerido sin resolver.

Mensajes: messageId, from/to, taskId, tipo (assignment, progress, clarification, result, blocker), sequence y payload. Resultados: estado, resumen, artefactos, diff, evidencia y errores. Recuperar el estado persistido y evitar duplicar efectos de resultado desconocido. No simular llamadas cuando un modelo no soporta herramientas.

Aceptación: F052–F055/T052–T055 conservan su identificación histórica. Verificar subagentes personalizados, panel de agentes, equipo/tareas, mensajes, coordinación y ejecución directa sin autorizaciones. Todo desde la misma sesión de TUI. Codex prepara las pruebas; la Dot audita; Sebastián ejecuta.
