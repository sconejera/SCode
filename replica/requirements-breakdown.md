# Desglose de requisitos agrupados

Los padres F023 y F064 conservan sus IDs, alcance y casos T023/T064. Los hijos de esta tabla son criterios de aceptación adicionales; no alteran el denominador histórico de 117 ni los 41 casos derivados de Cue. Cada fila sigue abierta.

| ID hijo | Padre | Conducta y prueba separada |
|---|---|---|
| F023.1 | F023/T023 | Inventariar flags de la CLI fijada; por cada flag, comparar argumentos requeridos, defaults y valores rechazados. |
| F023.2 | F023/T023 | Por variable documentada, verificar si está ausente, es válida o inválida y qué configuración prevalece. |
| F023.3 | F023/T023 | Comparar transporte de entrada, stdout, stderr y formato texto/JSON/stream del flujo headless. |
| F023.4 | F023/T023 | Capturar códigos de salida y errores para éxito, entrada inválida, autorización fallida y cancelación, sin inferir valores. |
| F064.1 | F064/T064 | Preview: abrir, refrescar, detener y reportar una vista local que no carga. |
| F064.2 | F064/T064 | Navegador integrado: navegar, cambiar contexto, capturar error y verificar límites por permisos. |
| F064.3 | F064/T064 | Terminal: separar salida, entrada, cierre, código y recuperación tras desconexión. |
| F064.4 | F064/T064 | Diff: archivo nuevo, modificado, borrado y binario; verificar estado mostrado y que abrir la vista no muta el workspace. |
| F064.5 | F064/T064 | Revisión: verificar navegación entre cambios, acciones disponibles y persistencia de estado al reabrir. |

Para cualquier requisito agrupado restante, aplicar la misma regla: un comportamiento observable por hijo, fuente y versión explícitas, precondiciones, pasos, salida y errores. El padre queda abierto mientras falte un hijo o no se haya completado su inventario.
