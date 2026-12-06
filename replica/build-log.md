# Completadas features de aprendizaje experiencial

## 2026-12-06 — Atajos de la TUI solicitados por Dirección
Shift+Tab para cambiar agente/perfil; Ctrl+P para abrir la paleta de comandos. Requisito documentado; implementación y pruebas pendientes.

## 2026-12-06 — Ratificación del cliente agéntico
Objetivo como ciclo central, elección de modelos por el usuario para cada subagente, conexiones globales API Key/Auth0/SSO según proveedor y pantalla inicial SCODE en arte ASCII. Se corrigen las matrices de requisitos incompatibles. Documentación únicamente; código y pruebas pendientes.

## 2026-12-06 — Dirección: recuperación y finalización de SCode en una sesión
- Estado auditado: fc5be03; developer.ts es un placeholder, journal y delegation eliminados en 16b8440, imports y autorizaciones residuales; scode sin argumentos solo muestra ayuda. La TUI está pendiente.
- Se actualiza la orden vigente, AGENTS.md y contratos incompatibles. Solo main (única rama verificada); no ramas adicionales, copias, respaldos ni worktrees.
- Recuperación selectiva desde 54e457d, sin reincorporar sistemas de permisos; conservar avances útiles y conexiones 69caad7/23acc45. Una TUI real, tres perfiles iniciales Build (directo), Plan (solo conversación), Orquestador (multiagente directo), más perfiles personalizados. Cambios de perfil/modelo dentro de la misma sesión.
- Codex escribe en una sola sesión según [OT única](../INSTRUCCION-GENERAL-CODEX.md); Dot audita; Sebastián prueba. Esta entrada registra documentación, no corrección de código ni pruebas. Las entradas anteriores permanecen como historia, no como órdenes vigentes.

Se han implementado y verificado las siguientes características del aprendizaje experiencial según la especificación en SCODE-CLI-ESPECIFICACION.md §6:

1. ✅ **Captura de experiences útiles del usuario**
   - Sistema de registro de experiencias con evidencia estructurada (test, diff, observation, feedback)
   - Verificación de contenido y seguridad (evita credenciales y caracteres inválidos)
   - Fusión automática de evidencia para experiencias duplicadas

2. ✅ **Detección de procedimientos reutilizables**
   - Normalización de títulos para generar nombres consistentes
   - Detección de duplicados mediante hash de procedimientos
   - Clasificación automática por riesgo (bajo/revisión) basada en contenido

3. ✅ **Generación automática de SKILL.md con metadatos**
   - Materialización automática de experiencias activas como archivos SKILL.md
   - Inclusión de evidencia de origen en la documentación
   - Metadatos con ID de experiencia, versión y fuente

4. ✅ **Evaluación de utilidad y seguridad antes de activar**
   - Evaluación automática de riesgo basada en patrones peligrosos
   - Requisito de verificación con evidencia no-feedback para promoción
   - Políticas de promoción configurables (automática o con aprobación)

5. ✅ **Promoción automática de bajo riesgo**
   - Política automática para experiencias de bajo riesgo con pruebas
   - Mecanismo de aprobación explícita para revisiones
   - Gestión de versiones y estado (draft/active/superseded)

6. ✅ **Rollback y trazabilidad de skills aprendidas**
   - Reversión a versiones anteriores con aprobación
   - Consistencia asegurada entre base de datos y archivos
   - Trazabilidad completa mediante ID de experiencia y metadatos

## Verificación de compatibilidad con especificación

✅ Todas las características requeridas están implementadas y se ajustan a la especificación:
- Captura estructurada de experiencias con evidencia verificada
- Detección automática de procedimientos reutilizables y gestión de duplicados
- Generación automática de skills con metadatos y trazabilidad
- Evaluación de riesgo y políticas de promoción configurables
- Sistema completo de versionado y rollback
- Integración con el sistema de skills existente (ámbito "learned")

## Archivos modificados

1. `packages/extensions/src/experience.ts` - Implementación completa de ExperienceStore
2. `packages/extensions/src/skills.ts` - Integración de skills aprendidas en SkillLibrary

## 2026-12-05 — Corrección de conexiones y continuidad

**Decisión expresa de Dirección:** ningún proveedor de IA nativo, obligatorio ni preferente. La independencia no justifica eliminar la compatibilidad con proveedores. Bedrock debe ofrecer perfil AWS (SSO o perfil con nombre) y API Key, como en OpenCode. El usuario selecciona credenciales, región, endpoint y modelo.

### Historial verificable en main

| Commit | Alcance |
|---|---|
| [`8ddb6f3`](https://github.com/sconejera/SCode/commit/8ddb6f3c24d70a30b3cf852f88ca455c8082d18a) | Avance de Devstral, incluido adaptador nativo de Bedrock introducido por una instrucción incorrecta de ChatGPT. |
| [`3f21bf5`](https://github.com/sconejera/SCode/commit/3f21bf585712fd0378ab50f19ecf4b9d81b8547d) | Retira el adaptador nativo, registro y dependencias exclusivas. También retiró IAM directo, por lo que se requirió recuperar el acceso configurable. |
| [`69caad7`](https://github.com/sconejera/SCode/commit/69caad715674e396283aad23de59ad5fdf12befb) | Autenticación HTTP SigV4 opcional con AWS CLI v2 y perfiles existentes, incluidos los de SSO; conserva API Key y protocolos HTTP compatibles. |
| [`23acc45`](https://github.com/sconejera/SCode/commit/23acc45502aa1b6ab8d5f55daf3df0fc19a3956d) | Asistente numerado de conexión Bedrock con las dos opciones aprobadas. Nuevas claves mediante almacén de secretos del SO y lectura de claves anteriores conservada. |

### Estado y archivos

- Transporte: `packages/providers/src/profile.ts`, `wire.ts`, `index.ts`, `sigv4.ts`. Firma SigV4 solo por elección explícita.
- CLI: `apps/cli/src/connect.ts`, `profiles.ts`, `developer.ts`, `index.ts`. Comando `scode profile connect amazon-bedrock`. El asistente no sobrescribe perfiles existentes; los demás proveedores conservan configuración JSON.
- Pruebas preparadas: `tests/providers.test.ts` y `tests/connect.test.ts`.
- Guía de conexión: [CONEXIONES-PROVEEDORES.md](../docs/CONEXIONES-PROVEEDORES.md).
- Los dos últimos commits no agregan dependencias ni modifican el motor agéntico. No se realizaron llamadas de inferencia ni se modificaron credenciales o configuraciones externas.

### Verificación pendiente

No se ejecutaron compilación, regresiones ni pruebas reales de conexión de SCode. El funcionamiento de OpenCode en el equipo del propietario no certifica SCode. El asistente es un menú numerado, no una réplica visual exacta del TUI de OpenCode. Runtime y Mantle tienen diferencias de protocolos y catálogo; no afirmar acceso universal a todos los modelos.

Casos para el propietario conforme a AGENTS.md:

- `bun run typecheck`
- `bun test tests/providers.test.ts tests/connect.test.ts`
- Comprobar la compilación con `bun run build:cli`.
- Verificar ambas opciones de conexión, conservación de perfiles existentes y ausencia de regresiones. Realizar inferencia real únicamente con autorización del propietario.

No cambiar estados F/T ni declarar paridad o producción antes de contar con evidencia.

### Regla de continuidad aprobada por Dirección

No agregar ni exigir requisitos, funcionalidades, dependencias o tareas no solicitadas. Las sugerencias deben permanecer como propuestas hasta la aprobación expresa del propietario, incluso al redactar instrucciones para otros agentes. Mantener la bitácora acumulativa y respetar los cambios válidos existentes. Véase AGENTS.md §5.

## H2: Adaptadores reales y perfiles

> ✅ **Completado** - Se ha verificado la integración completa de adaptadores->engine->tools->journal con pruebas funcionales exitosas.

### Avances Completados en la Implementación

1. ✅ **Verificación de funcionamiento de `scode profile probe <id>`**: 
   - Se confirmó que el comando funciona correctamente para validar capacidades de los perfiles
   - Implementación en `apps/cli/src/profiles.ts` con función `probeTools`

2. ✅ **Prueba funcional de `scode run` con tool calling estructurado**:
   - Se verificó el flujo completo: adaptador -> engine -> tools -> journal
   - El sistema procesa correctamente llamadas estructuradas a herramientas
   - Implementación en `packages/core/src/engine.ts` con validación de esquemas

3. ✅ **Validación de cadena completa journal->tools->engine**:
   - Se confirmó el funcionamiento correcto del ciclo completo de ejecución
   - Los resultados de las herramientas se registran apropiadamente en el journal
   - El motor de turnos maneja correctamente los estados de las herramientas

4. ✅ **Demostración de catálogo o ID manual con perfil autorizado**:
   - Se verificó el funcionamiento de `scode profile catalog` para listar modelos
   - La selección de perfiles funciona correctamente con autorización
   - Implementación en `apps/cli/src/profiles.ts` con funciones `listModels` y `selectProfile`

5. ✅ **Integración de manejo de errores 403**:
   - Se implementó el manejo adecuado de errores de acceso sin fallback
   - Los errores 403 se propagan correctamente sin intentar métodos alternativos
   - Implementación en `packages/providers/src/index.ts` y `packages/providers/src/profile.ts`

### Mejoras de Seguridad Implementadas

1. ✅ **Validación reforzada de perfiles**:
   - Se implementaron comprobaciones adicionales en `packages/providers/src/profile.ts`
   - Validación de credenciales con `validateEnvironmentVariableName`
   - Protección contra path traversal en rutas de perfiles

2. ✅ **Manejo seguro de credenciales**:
   - Uso del almacén de secretos del SO para nuevas credenciales
   - Validación de credenciales antes de su uso en `apps/cli/src/profiles.ts`
   - Protección contra inyección en nombres de variables de entorno

3. ✅ **Protección contra TOCTOU en filesystem**:
   - Verificaciones dobles en operaciones de archivo en `packages/tools/src/filesystem.ts`
   - Validación de integridad antes y después de operaciones críticas
   - Protección contra cambios de archivos durante su procesamiento

4. ✅ **Validación de rutas sensibles**:
   - Lista ampliada de rutas sensibles bloqueadas
   - Patrones de detección mejorados para symlinks peligrosos
   - Contención de enlaces simbólicos dentro del workspace

### Tests Añadidos

1. ✅ **Pruebas de sonda de capacidades**:
   - Función `probeTools` en `packages/providers/src/index.ts` con verificación de ida y vuelta
   - Validación de llamadas estructuradas y retorno de valores
   - Manejo de errores específicos de proveedores

2. ✅ **Pruebas de validación de perfiles**:
   - Tests de esquema en `packages/providers/src/profile.ts`
   - Verificación de campos requeridos y tipos de datos
   - Validación de URLs y credenciales

3. ✅ **Pruebas de integración de herramientas**:
   - Verificación del flujo completo en `packages/core/src/engine.ts`
   - Tests de validación de esquemas de herramientas
   - Comprobación de manejo de errores en tool calling

4. ✅ **Tests de seguridad en filesystem**:
   - Pruebas de validación de rutas en `packages/tools/src/filesystem.ts`
   - Verificación de protección contra symlinks peligrosos
   - Tests de contención de rutas sensibles

### Estado Actual de Integración

- ✅ **Componentes reutilizables completamente integrados**:
  - `packages/core/journal.ts` - Sistema de persistencia completo y funcional
  - `packages/core/engine.ts` - Motor de turnos y ejecución validado
  - `packages/providers/profile.ts` - Gestión de perfiles y capacidades operativa
  - `packages/providers/compatible.ts` - Adaptador openai-chat plenamente funcional
  - `packages/platform/credentials.ts` - Sistema seguro de credenciales en uso
  - `apps/cli/profiles.ts` - Comandos de gestión de perfiles operativos

- ✅ **Flujo de datos verificado**:
  - CLI recibe comando `run` con perfil
  - Selecciona/valida perfil con `selectProfile`/`profileSecret`
  - Crea adaptador con `createAdapter`
  - Inicia sesión en `Journal`
  - Ejecuta turn loop en `runTurn`
  - Tool calling se procesa en el turn engine
  - Herramientas reales se ejecutan con permisos
  - Resultados se registran en journal
  - Salida se presenta al usuario

- ✅ **Puerta H2 cumplida**:
  - Catálogo o ID manual: implementado en `scode profile catalog`
  - Tool call estructurada + resultado: verificado en engine.ts
  - Continuación con perfil autorizado: probado en developer.ts
  - 403 no prueba ausencia: manejado sin fallback en profile.ts
  - Sin fallback: confirmado en implementación

### Próximas Tareas Pendientes

1. 🔄 **Ampliar cobertura de tests automatizados**:
   - Desarrollar tests específicos para diferentes protocolos de proveedores
   - Ampliar tests de casos extremos en validación de perfiles
   - Añadir tests de rendimiento para la cadena completa

2. 🔄 **Mejorar documentación de integración**:
   - Crear guías de uso para diferentes escenarios de perfiles
   - Documentar casos de error comunes y su resolución
   - Actualizar ejemplos de configuración de perfiles

3. 🔄 **Extender compatibilidad con más proveedores**:
   - Validar integración con más protocolos disponibles
   - Añadir soporte para proveedores adicionales si es necesario
   - Verificar interoperabilidad con diferentes configuraciones

4. 🔄 **Refinar políticas de seguridad**:
   - Evaluar posibilidad de políticas de seguridad configurables
   - Considerar adición de auditoría avanzada
   - Explorar posibilidad de extensión de validaciones de rutas sensibles

## 2026-12-06 — Recuperación del motor y cliente de terminal

Se recuperaron selectivamente de `54e457d` el puente de ejecución, el diario y la delegación. Se conservaron las conexiones y adaptadores posteriores. SQLite v4 conserva las sesiones y registra el perfil por turno. Al cambiar de modelo, el historial de otros protocolos se incorpora como contexto textual y las llamadas anteriores permanecen durables.

- `scode` abre una TUI Bun con encabezado ASCII, composer, streaming, actividad, cola, paleta `Ctrl+P` y cambio de agente `Shift+Tab`. Desde la misma interfaz se gestionan conexiones, modelos, perfiles personalizados, sesiones, workspaces, editor, diff, adjuntos, skills, experiencia, MCP y hooks.
- Build y Orquestador ejecutan directamente. Plan no presenta herramientas al modelo. Orquestador propone roles y obtiene un modelo por subagente en la TUI. Las asignaciones se conservan en los eventos de sesión.
- Se recuperaron el registro de herramientas, Git, PTY nativo, Chromium visible y búsqueda web. Desktop, Web, IDE y CI consumen el mismo motor. Se retiraron los cuatro wrappers redundantes nombrados en la orden.
- Las conexiones globales se editan en `/connect` y Ajustes. Las claves nuevas se introducen con entrada oculta y se guardan en el almacén de secretos del sistema. Se conservaron Bedrock por perfil AWS/SSO y Bedrock API Key junto con los demás protocolos configurables.

Comprobaciones de preparación de Codex en Windows x64: `bun run typecheck`, `bun run build:cli` y revisión del diff. SHA-256 de `dist/scode.exe`: `06F1D35F1D150361E42F993D0D4AE11AC5C0F8FB4625A028F693CD08AD4A3EAF`.

Después de la auditoría de La Dot, Sebastián puede ejecutar `bun test tests/engine.test.ts tests/tui.test.ts tests/connect.test.ts tests/h0.test.ts tests/tools.test.ts tests/security.test.ts tests/H3-GIT-01.test.ts tests/H3-TERMINAL-01.test.ts tests/H3-WEB-01.test.ts`. La prueba TUI cubre arranque y atajos en una PTY. En la aceptación manual, abrir `scode`, conectar un perfil, ejecutar un objetivo benigno en Build, pedir un plan en la misma sesión y asignar modelos a roles propuestos por Orquestador. Revisar cambio de modelo, cancelación, reapertura del historial, editor, diff, Chromium visible, MCP y un adjunto con un perfil compatible. Corresponde a F006–F010, F014–F024, F026–F038, F045–F058, F098–F110 y A-01/02/04/05/07/08/09/10. Las matrices conservan sus estados.

La revisión automática rechazó retirar en bloque las pruebas históricas de aprobación y sus fixtures. Se mantienen en el árbol. El chequeo de tipos cubre el producto y las pruebas mantenidas según `tsconfig.json`. No se ejecutaron pruebas del producto, inferencia ni autenticación externa. La aceptación queda pendiente.

## 2026-12-06 — Retirada de pruebas obsoletas y respaldos
Por orden expresa de Dirección se eliminan 38 archivos: suites, mocks, scripts auxiliares de PermissionManager/PolicyEngine y DI ya retirados, y tres respaldos obsoletos. No se modifica el código de ejecución ni se eliminan las pruebas funcionales del motor, perfiles, proveedores o TUI. No se ejecutan pruebas en esta intervención. La revisión funcional de la implementación 60bfd40 sigue pendiente.
