# Plan completo y checklist de entrega

**Meta innegociable:** paridad funcional exacta con Claude Code en la línea base acordada, incluida su interfaz pública de skills. Marca y motor propios; sin OpenCode, Claude Code ni otro agente como motor. APIs configurables. Todas las brechas siguen en el alcance y no cuentan como paridad. No se autoriza iniciar Codex desde este documento.

## 0. Preparación
- [x] Paquete documental, matriz inicial y responsables en AGENTS.md.
- [x] RTK 1.3.0 instalado en Windows y hook global PreToolUse para Bash configurado y marcado confiable; ejecución en una sesión aún no observada.
- [ ] Sebastián autoriza expresamente el inicio de Codex y la cuota. Confirmar MegaCave, RTK, Ponytail FULL y Token Efficiency en la sesión que se usará. No desactivar el hook de RTK.
- [ ] Fijar versión de Claude Code por superficie, SO, plan, permisos y flags. No mezclar funciones de versiones distintas sin registrarlo.

## 1. Recon de caja negra
- [ ] Cruzar documentación, changelog, comandos, interfaz, configuración y plataformas. Atomizar filas agrupadas sin sacar funciones del total.
- [ ] Registrar entrada, precondiciones, estado, efectos, errores y evidencia de referencia por requisito. Sebastián ejecuta las pruebas observacionales del original.
- [ ] Cubrir CLI, Windows/escritorio, IDE, CI, web, móvil, remoto, integraciones y administración, conforme a la matriz. Las variantes alojadas o sin acceso quedan abiertas y con causa documentada.

## 2. Arquitectura y diseño
- [ ] Aprobar núcleo propio, contratos de eventos, permisos, sesiones, checkpoints y ejecutor; adaptadores de API, configuración y credenciales seguras.
- [ ] Especificar GUI/CLI, diff, permisos, estados y accesibilidad. Documentar el flujo exacto, no solo la composición visual.
- [ ] Aterrizar todos los requisitos de skills y capacidades de modelos en skills-compat.md y model-capabilities.md. Sin falsos positivos de tool calling.

## 3. Implementación de un flujo completo
- [ ] Entrada de API y modelo → detección → repo de ensayo → tool call estructurada autorizada → diff → comandos de prueba para Sebastián → reanudación → restaurar archivos sin cambiar conversación.
- [ ] Implementar casos de API con/sin catálogo, modelos con/sin tools y modelos no verificables. Sin fallback de modelo.
- [ ] Implementar un primer conjunto de fixtures de skills originales sin modificarlas. Codex escribe código y prepara pruebas; no las corre.

## 4. Completar cobertura
- [ ] Cerrar requisitos locales restantes: contexto, sesiones, terminal, Git, permisos, checkpoints, skills, hooks, plugins, MCP y subagentes.
- [ ] Cubrir todas las integraciones y superficies restantes. Construir equivalentes propios donde corresponda; lo que no sea equivalente queda como brecha visible.
- [ ] Compatibilidad con cada variante documentada del formato y ciclo de vida de skills; demostrar dependencias resueltas o explicar cuáles faltan.

## 5. Auditoría y pruebas en cada hito
- [ ] Codex entrega archivos, diff o commit, IDs y pruebas preparadas.
- [ ] La Dot audita estáticamente el diff, sin Codex. Registra hallazgos con evidencia y verifica las correcciones de código por separado.
- [ ] Sebastián ejecuta pruebas unitarias/integración/aceptación que correspondan y aporta salidas. Comparar contra el original con mismos estados y permisos.
- [ ] En cada fila registrar versión, prueba, resultado original, resultado de la réplica y dictamen. Un cambio posterior invalida la evidencia afectada hasta volver a probar.

## 6. Cierre de paridad
- [ ] Todas las funciones de referencia de la línea base tienen evidencia comparativa; no quedan filas parciales, bloqueadas, sin prueba ni retiradas del denominador.
- [ ] Se validan por separado las extensiones multimodelo. La calidad del texto generado no sustituye la prueba de herramientas, estado y efectos.
- [ ] Documentar instrucciones de uso y resultados confirmados. No publicar ni desplegar sin autorización.

## 7. Decisiones y ampliaciones SCode CLI
- [x] Documentar Bun, CLI-first, ciclo equivalente a Claude Code y arquitectura adaptada en [especificación integral](replica/SCODE-CLI-ESPECIFICACION.md).
- [ ] Validar Bun/SQLite/PTY/paquete por plataforma y cliente Desktop opcional.
- [ ] Preparar y comprobar A-01…A-12: objetivos, router, skills automáticas/experienciales, adjuntos, navegador visible, multiagente y primera entrega real integrada.
- [ ] Mantener F/T históricos, completar todas las superficies y evidencia. Orden general preparada, no enviada; autorización pendiente.
