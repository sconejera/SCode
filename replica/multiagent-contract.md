# Orquestación multiagente | F052–F055

Contrato propuesto para asistentes de desarrollo sobre repositorios autorizados; la disponibilidad y los detalles de Claude Code se validan por superficie. No se activa ningún agente externo por escribir esta especificación.

Cada delegación tiene taskId, parentTurnId, agentId, scope de workspace/rutas, tipo de salida, profileId explícito, política efectiva, presupuesto/límite y fecha límite. El director (agente padre) emite una propuesta; el orquestador valida capacidad del modelo, límites y política antes de ponerla en cola. No elevar permisos del padre, cambiar el proveedor elegido a escondidas ni enviar al hijo más contexto del necesario.

Estados: queued, running, waiting_permission, completed, failed, cancelled, interrupted. Reservar cupo antes de ejecutar; limitar concurrencia por sesión, equipo y workspace. Si dos tareas requieren escribir en la misma área, serializar o aislar worktrees y presentar un diff para revisión. Ninguna fusiona, publica o aplica cambios automáticamente sin autorización. Persistir identidad, asignación y eventos; propagación de cancelación padre→hijos y liberación del cupo en todos los estados finales.

Comunicación: mensajes con messageId, from/to, taskId, tipo (assignment, progress, clarification, result, blocker), sequence y payload saneado. Desduplicación por ID; un mensaje solo lo recibe un miembro con acceso. Resultado: estado, resumen, artefactos, diff, pruebas propuestas y causa de error. Si el proceso muere, reconciliar usando estado persistido; no repetir comandos de efecto desconocido. Que un modelo no soporte herramientas es un estado explícito, no una razón para sustituirlo.

Aceptación: comparar subagente personalizado (F052), panel de agentes (F053), equipo y tareas (F054) y mensajes entre sesiones (F055) por separado. Casos: delegación autorizada y denegada; modelo incompatible sin fallback; dos tareas sobre la misma ruta; reinicio con una tarea en curso; cancelación propagada; error sin pérdida del resto del equipo; mensaje duplicado; resultado aislado y revisión del diff. Conservar T052–T055 y detallar cada caso en el hito; Sebastián ejecuta contra original y réplica.
