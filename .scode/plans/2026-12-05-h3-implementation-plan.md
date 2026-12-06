# Plan de Implementación H3 - Terminal real, Git, búsqueda web pública y ejecución de herramientas con política; contexto y compactación

Fecha: 2026-12-05. Base auditada: 1424560bd5755c0d90e1f099871d66f91f158ca4. Plan específico para hito H3 del plan maestro. No se reduce ningún requisito por estar en un hito intermedio.

## Resultado esperado para H3
Un usuario puede utilizar una terminal real con PTY, ejecutar comandos Git completos, realizar búsquedas web públicas, y ejecutar todas las herramientas con políticas de permisos efectivas. El contexto se maneja adecuadamente con compactación cuando es necesario, y se respetan los límites de snapshot. Se implementa cancelación de árboles de procesos y manejo adecuado de rutas con Unicode.

## Componentes a implementar

### 1. Terminal real con PTY persistente
Implementar terminal real con soporte PTY (pseudo-terminal) persistente que funcione en Windows (ConPTY), Linux y macOS (openpty).

#### Archivos a crear/modificar:
- `packages/tools/src/terminal.ts` - Nuevo: Implementación de terminal PTY
- `packages/tools/src/types.ts` - Modificar: Añadir tipos para terminal PTY
- `packages/core/src/tools/registry.ts` - Modificar: Registrar herramienta de terminal
- `packages/providers/src/compatible.ts` - Modificar: Añadir soporte para terminal en adaptadores

#### Pasos detallados:
- [ ] Implementar adaptador PTY usando Bun.Terminal para Windows/ConPTY y POSIX/openpty
- [ ] Añadir soporte para redimensionamiento de terminal
- [ ] Implementar manejo de señales (Ctrl+C, exit, terminación de descendientes)
- [ ] Añadir soporte para pipes vs PTY según contexto
- [ ] Implementar sistema de persistencia para sesiones de terminal
- [ ] Añadir timeout y cancelación por árbol de procesos
- [ ] Validar funcionamiento en Windows PowerShell/CMD, WSL, Linux y macOS
- [ ] Implementar tests unitarios para diferentes plataformas
- [ ] Crear pruebas de integración con comandos reales

### 2. Herramientas Git completas
Implementar herramientas Git mutantes completas con soporte para todas las operaciones comunes.

#### Archivos a crear/modificar:
- `packages/tools/src/git.ts` - Nuevo: Implementación completa de herramientas Git
- `packages/tools/src/types.ts` - Modificar: Añadir tipos para operaciones Git
- `packages/core/src/tools/registry.ts` - Modificar: Registrar herramientas Git
- `packages/core/src/engine.ts` - Modificar: Integrar herramientas Git en el motor

#### Pasos detallados:
- [ ] Implementar git_status con información detallada de estado
- [ ] Implementar git_diff con soporte para diferentes formatos
- [ ] Añadir soporte para git_commit, git_push, git_pull, git_checkout
- [ ] Implementar git_log con filtros y formato personalizable
- [ ] Añadir soporte para ramas, merges y conflictos
- [ ] Implementar manejo de credenciales para repos remotos
- [ ] Añadir validación de rutas y worktrees
- [ ] Crear tests unitarios para cada operación Git
- [ ] Implementar pruebas de integración con repositorios reales

### 3. Búsqueda web pública
Implementar capacidad de búsqueda web pública con resultados estructurados.

#### Archivos a crear/modificar:
- `packages/tools/src/web.ts` - Nuevo: Implementación de búsqueda web
- `packages/tools/src/types.ts` - Modificar: Añadir tipos para búsqueda web
- `packages/core/src/tools/registry.ts` - Modificar: Registrar herramienta de búsqueda web
- `packages/providers/src/profile.ts` - Modificar: Añadir configuración para búsqueda web

#### Pasos detallados:
- [ ] Implementar buscador web con múltiples motores (Google, DuckDuckGo, etc.)
- [ ] Añadir procesamiento de resultados con extracción de snippets
- [ ] Implementar límites de resultados y paginación
- [ ] Añadir filtrado por tipo de contenido (news, images, etc.)
- [ ] Implementar cache para evitar búsquedas repetidas
- [ ] Añadir manejo de errores y rate limiting
- [ ] Crear tests unitarios para parsing de resultados
- [ ] Implementar pruebas de integración con motores reales

### 4. Sistema de políticas y permisos efectivos
Implementar sistema completo de políticas y permisos para todas las herramientas.

#### Archivos a crear/modificar:
- `packages/core/src/policy.ts` - Nuevo: Implementación del sistema de políticas
- `packages/core/src/permissions.ts` - Nuevo: Gestión de permisos
- `packages/core/src/engine.ts` - Modificar: Integrar sistema de políticas
- `packages/tools/src/filesystem.ts` - Modificar: Añadir verificación de permisos

#### Pasos detallados:
- [ ] Implementar PolicyEngine con reglas configurables
- [ ] Añadir soporte para diferentes niveles de permisos (read, write, execute)
- [ ] Implementar sistema de aprobación de permisos
- [ ] Añadir contexto de workspace y scope de archivos
- [ ] Implementar validación de rutas contra scope en ejecución
- [ ] Añadir detección de symlink/junction y contención
- [ ] Crear sistema de logging de decisiones de permisos
- [ ] Implementar tests unitarios para diferentes escenarios de permisos
- [ ] Crear pruebas de integración con políticas reales

### 5. Sistema de contexto y compactación
Implementar sistema de manejo de contexto con compactación cuando sea necesario.

#### Archivos a crear/modificar:
- `packages/core/src/context.ts` - Nuevo: Sistema de manejo de contexto
- `packages/core/src/compaction.ts` - Nuevo: Implementación de compactación
- `packages/core/src/engine.ts` - Modificar: Integrar sistema de contexto
- `packages/storage/src/database.ts` - Modificar: Añadir tablas para contexto

#### Pasos detallados:
- [ ] Implementar ContextBuilder con instrucciones efectivas
- [ ] Añadir preservación de pares de llamada/resultado durante compactación
- [ ] Implementar sistema de resumen versionado con referencias
- [ ] Añadir límites por modelo para contexto
- [ ] Implementar compactación automática cuando se alcanzan límites
- [ ] Añadir preservación de historia original para reanudación
- [ ] Crear sistema de métricas (medidas vs estimadas vs no disponibles)
- [ ] Implementar tests unitarios para compactación
- [ ] Crear pruebas de integración con contexto grande

### 6. Cancelación de árbol de procesos
Implementar sistema robusto de cancelación de árboles de procesos.

#### Archivos a crear/modificar:
- `packages/platform/src/process.ts` - Nuevo: Gestión avanzada de procesos
- `packages/tools/src/terminal.ts` - Modificar: Integrar cancelación de procesos
- `packages/core/src/engine.ts` - Modificar: Añadir soporte para cancelación

#### Pasos detallados:
- [ ] Implementar Job Objects en Windows para gestión de grupos de procesos
- [ ] Añadir soporte para terminación de descendientes en Unix-like
- [ ] Implementar sistema de seguimiento de procesos hijos
- [ ] Añadir cancelación propagada en árboles de procesos
- [ ] Implementar timeout y fuerza de terminación cuando sea necesario
- [ ] Añadir manejo de procesos zombie
- [ ] Crear tests unitarios para diferentes escenarios de cancelación
- [ ] Implementar pruebas de integración con procesos reales

## Requisitos específicos de H3 (F007-F013, F032-F035, F039-F044)

### Requisitos de terminal y procesos (F007-F013):
- F007: Ejecutar comandos en terminal real con PTY persistente
- F008: Manejar señales y terminación de procesos correctamente
- F009: Soportar rutas con Unicode y caracteres especiales
- F010: Gestionar symlinks/junctions con contención adecuada
- F011: Cancelar árboles de procesos completos
- F012: Redimensionar terminal y manejar cambios de tamaño
- F013: Persistir sesiones de terminal entre reinicios

### Requisitos de Git (F032-F035):
- F032: Ejecutar operaciones Git completas (status, diff, commit, push, pull)
- F033: Manejar conflictos de merge y ramas
- F034: Soportar worktrees y repositorios aislados
- F035: Integrar credenciales para repos remotos

### Requisitos de contexto y compactación (F039-F044):
- F039: Manejar contexto grande con compactación automática
- F040: Preservar pares de llamada/resultado durante compactación
- F041: Mantener historia original para reanudación
- F042: Medir y limitar contexto por modelo
- F043: Conservar objetivo, permisos y evidencia tras compactación
- F044: Respetar límites de snapshot y tamaño máximo

## Puerta de aceptación H3
Para pasar la puerta H3, se debe demostrar:
1. Cancelación de árbol de procesos funcionando correctamente
2. Rutas con Unicode manejadas adecuadamente
3. Conflictos de Git resueltos correctamente
4. Reanudación de sesiones con contexto compactado
5. Permisos efectivos aplicados a todas las herramientas
6. Límites de snapshot respetados

## Tests preparados para verificación
1. Tests unitarios para cada componente nuevo
2. Tests de integración para flujos completos
3. Tests de plataforma específica (Windows/WSL/Linux/macOS)
4. Tests de cancelación de procesos
5. Tests de compactación de contexto
6. Tests de permisos y políticas
7. Tests de operaciones Git completas
8. Tests de búsqueda web pública

## Archivos modificados/creados resumen:
- `packages/tools/src/terminal.ts` (nuevo)
- `packages/tools/src/git.ts` (nuevo)
- `packages/tools/src/web.ts` (nuevo)
- `packages/tools/src/types.ts` (modificado)
- `packages/core/src/policy.ts` (nuevo)
- `packages/core/src/permissions.ts` (nuevo)
- `packages/core/src/context.ts` (nuevo)
- `packages/core/src/compaction.ts` (nuevo)
- `packages/platform/src/process.ts` (nuevo)
- `packages/core/src/tools/registry.ts` (modificado)
- `packages/core/src/engine.ts` (modificado)
- `packages/providers/src/compatible.ts` (modificado)
- `packages/providers/src/profile.ts` (modificado)
- `packages/storage/src/database.ts` (modificado)
- Tests correspondientes para cada componente

## Notas importantes:
1. Todos los componentes deben seguir la arquitectura establecida con Bun como runtime principal
2. No se debe incorporar ningún motor agentivo externo
3. Las herramientas deben ser reales, no simulaciones
4. Se debe mantener compatibilidad con SQLite mediante bun:sqlite
5. Todo el código debe ser TypeScript estricto
6. Se deben seguir las prácticas de seguridad establecidas en hitos anteriores
7. No se debe prometer rollback universal, solo para archivos registrados
8. El sistema debe manejar correctamente Unicode en todas las plataformas