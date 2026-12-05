# AGENTS.md | Reglas de desarrollo del proyecto

Aplica a todo el trabajo de Codex en este proyecto. Leer primero este archivo, luego INSTRUCCIONES.md y el bloque correspondiente de replica/build-log.md.

## 1. Inicio autorizado y herramientas obligatorias

- No iniciar, reanudar ni enviar una tarea a Codex hasta que Sebastián Conejera autorice expresamente el inicio y el uso de su cuota.
- Antes de escribir en cada sesión de desarrollo, cargar MegaCave, Ponytail FULL y Token Efficiency del entorno, y comprobar que RTK está disponible en la terminal donde se trabajará. Aplicar las cuatro durante todo el trabajo.
- **MegaCave**: aplicar la skill de ese nombre para mantener la comunicación breve, sin perder decisiones ni evidencia.
- **RTK**: canalizar por RTK los comandos de inspección y desarrollo que soporte. No perder códigos de salida, errores ni evidencia. Si un comando puntual no es compatible, indicar la excepción técnica; no omitir RTK en el resto.
- **Ponytail FULL**: quitar sobreingeniería, reutilizar lo válido y evitar duplicaciones. No usar ULTRA ni reducir funcionalidad para ahorrar cuota.
- **Token Efficiency**: usar la skill instalada del entorno local por nombre en el entorno activo. Leer solo el contexto necesario para el bloque y emitir resúmenes concisos y comprobables.
- Si falta una herramienta o skill obligatoria en el entorno efectivo, informar el bloqueo antes de escribir. No sustituirla, instalarla ni afirmar que se usó sin evidencia.

## 2. Responsabilidades y cierre del hito

1. **Codex escribe.** Implementa el bloque autorizado, los archivos de prueba previstos y la documentación mínima para entregar. No audita su propio código como aprobación formal y no ejecuta pruebas de la app. Entrega archivos cambiados, referencia del diff o commit si existe, IDs de requisitos, comandos de prueba para Sebastián y bloqueos. Deja auditoría y pruebas pendientes.
2. **La Dot audita.** Después de recibir el código, revisa el diff y los archivos pertinentes frente a la especificación y la matriz de paridad, sin usar Codex ni ejecutar pruebas del producto. Registra hallazgos, evidencia y dictamen. Si hay correcciones, Codex las escribe únicamente con autorización; la Dot vuelve a auditar el diff corregido.
3. **Sebastián ejecuta las pruebas.** Ejecuta las pruebas del original y de la réplica que correspondan al hito y aporta sus resultados. Ni Codex ni la Dot las ejecutan en su lugar. No declarar paridad ni cerrar un hito con revisión documental sola o sin resultados de prueba aportados por Sebastián.

Orden: implementación de Codex → auditoría independiente de la Dot → pruebas de Sebastián. El alcance sigue siendo paridad funcional total por ingeniería inversa de caja negra, motor propio, sin motores de terceros y con APIs públicas configurables por el usuario. La eficiencia no elimina requisitos ni altera criterios de aceptación.

## 3. Precedencia de las skills de desarrollo y contratos

Aplicar [CONTROL-PARIDAD-Y-SKILLS.md](replica/CONTROL-PARIDAD-Y-SKILLS.md) antes de invocar una skill vendorizada. Sus plantillas son auxiliares; prevalecen las decisiones del usuario y las reglas específicas de SCode. No usar parity.py como certificador ni reducir alcance. El [plan maestro](replica/PLAN-MAESTRO-IMPLEMENTACION.md) y el [contrato operativo](replica/runtime-contract.md) concretan los hitos sin cambiar autorización, responsabilidades ni matriz histórica.

## 4. Decisiones vigentes de producto
Leer [especificación integral SCode CLI](replica/SCODE-CLI-ESPECIFICACION.md), [ampliaciones](replica/AMPLIACIONES-SCODE-CLI.md) y [orden general](INSTRUCCION-GENERAL-CODEX.md). Bun es runtime principal; CLI independiente; motor orientado a objetivos con ciclo equivalente a Claude Code, multimodelo, skills experienciales, adjuntos y navegador visible. Estas decisiones prevalecen sobre propuestas técnicas anteriores; no cambian las reglas de autorización ni responsabilidades. La orden general queda preparada, no enviada.
