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


## 5. Regla obligatoria de Dirección: alcance, autorización y continuidad — 2026-12-05

Aplica a todos los asistentes, implementadores, subagentes, revisores y órdenes de trabajo de SCode.

- Ejecutar exactamente lo solicitado por el propietario. La autonomía de ejecución no autoriza cambiar objetivos, arquitectura, tecnologías, funcionalidades ni alcance.
- **Prohibido agregar, imponer, solicitar como obligatorio o delegar requisitos, funcionalidades, dependencias, restricciones, configuraciones o tareas que el propietario no haya pedido o aprobado.** No introducirlos indirectamente mediante prompts, órdenes de trabajo, planes de implementación, criterios de aceptación o instrucciones a otros agentes.
- Se pueden sugerir mejoras, indicando por qué serían útiles, su alcance y posibles costos o consecuencias. Mantenerlas separadas del trabajo autorizado. **Esperar siempre la aprobación expresa del propietario antes de implementarlas, convertirlas en requisitos o encomendar su ejecución.** Una recomendación de auditoría no equivale a autorización.
- No alterar funcionalidades válidas para corregir otra. Si un hallazgo contradice una decisión aprobada, informar la contradicción y no modificar esa decisión. No consumir recursos pagados ni modificar credenciales o infraestructura por iniciativa propia.
- Antes de editar, comprobar rama, HEAD, estado local y diferencias con el remoto. Conservar el trabajo existente, incluido el no confirmado. No revertir indiscriminadamente, sobrescribir avances ajenos, usar reset destructivo o force push ni crear ramas o respaldos no solicitados. Registrar cada cambio autorizado y su evidencia en la bitácora, sin reemplazar entradas anteriores.

### Independencia y acceso a proveedores

- Ningún proveedor de IA nativo, obligatorio o preferente. El usuario agrega sus cuentas, credenciales y modelos. Conservar la interoperabilidad mediante adaptadores de protocolo y mecanismos de autenticación configurables.
- Amazon Bedrock debe poder conectarse mediante **perfil AWS (SSO o perfil con nombre)** y **Bedrock API Key**, como en el flujo de OpenCode. No reincorporar el SDK/adaptador de inferencia nativo retirado ni eliminar los métodos de acceso configurables. No imponer cuenta, región, endpoint ni modelo.
- Antes de intervenir en conexiones, consultar [documentación de proveedores](docs/CONEXIONES-PROVEEDORES.md) y la [bitácora](replica/build-log.md). Preservar los avances de `69caad7` y `23acc45`; cualquier corrección posterior debe respetar el alcance autorizado y verificar regresiones. No declarar compatibilidad completa sin pruebas.
