# Ampliaciones de SCode CLI — aceptación pendiente
Complemento de las matrices históricas. IDs A-01…A-12 son identificadores nuevos de contrato, no sustituyen F/T ni se suman a 108/9. Mapear a filas/hijos existentes donde proceda antes de implementar; no inventar equivalencias. Todos PENDIENTES, sin pruebas ejecutadas.
| ID | Contrato y escenario de aceptación |
|---|---|
| A-01 | Objetivo real: corregir bug de autenticación con pruebas inicialmente fallidas, explorar, editar, ejecutar, corregir y verificar; entregar diff y evidencia, no solo texto. |
| A-02 | Ciclo: múltiples consultas y llamadas/resultados correlacionados, streaming fragmentado, respuesta sin tools con evidencia insuficiente, límite, bloqueo, denegación y cancelación; no falso éxito. |
| A-03 | CLI/Bun: instalar binario en equipo limpio sin Desktop/Node externo, abrir repo, ejecutar comando, persistir/reanudar; validar PTY, SQLite, procesos y empaquetado por plataforma. |
| A-04 | Router: modelos distintos por agente y modalidad, descubrir catálogo/ID manual, verificar tool calling, sin fallback oculto; proveedor incompatible, 403, costo no autorizado y ausencia de modelo. |
| A-05 | Skills: objetivo transversal activa automáticamente skills relevantes, carga progresiva y reevalúa durante tarea; invocación manual, guía, recursos/scripts y conflictos; probar originales sin cambios. |
| A-06 | Experiencia: resolver error repetible, crear skill versionada con evidencia, reutilizar en nueva sesión, mejorar con feedback, revertir y rechazar secretos/instrucciones inseguras. |
| A-07 | Adjuntos: CLI y Desktop reciben documentos, datos, código, imagen, video y audio; principal sin visión/audio delega a modelo autorizado; referencias, cobertura y límites visibles; sin modelo o permiso, bloqueo explícito. |
| A-08 | Browser: desde CLI sin Desktop abrir app local en navegador visible, navegar, inspeccionar DOM/consola/red, probar flujo, capturar evidencia, corregir y repetir; usuario pausa/interviene; login/CAPTCHA manual. |
| A-09 | Multiagente: feature transversal con tareas paralelas y modelos propios, contextos aislados, conflicto de edición, cancelación y recuperación; integrar diffs y comprobar objetivo padre. |
| A-10 | Durabilidad: interrumpir durante efecto, reanudar sin repetir efecto desconocido; conservar objetivo, permisos, resultados y evidencia tras compactación; restore independiente. |
| A-11 | Cliente Desktop opcional y CLI comparten estado/autoridad; CLI funciona sin GUI; verificar dos clientes, revisión y exclusión del turno; mantener otras superficies en alcance. |
| A-12 | Primera entrega integrada: instalación, modelo real autorizado, objetivo complejo (feature, migración o regresión), herramientas, skills, delegación, adjuntos, navegador, recuperación y resultado verificable; fixtures no acreditan modelo real. |

Evidencia por caso: versión/commit, plataforma, perfil/modelo, objetivo, fixture, permisos, secuencia observable, salidas, diff, criterios, límites y estado final. Para equivalencia con Claude Code comparar resultados y efectos en baseline comparable, no exigir misma redacción ni idéntico número de iteraciones. Para ampliaciones propias comparar con contrato. Codex prepara pruebas sin ejecutarlas; La Dot audita; el propietario ejecuta y aporta evidencia. Esto no impide que el producto SCode CLI, cuando esté en uso autorizado, ejecute pruebas como herramienta de su propio ciclo.

## Precisiones de aceptación tras investigación
A-02: verificar que Plan/Act opcional no sustituye ciclo adaptativo; probar respuesta final prematura y recuperación. A-03: Bun.Terminal en Windows ConPTY y POSIX, pipes vs PTY, resize, Ctrl+C, exit, terminación de descendientes, ejecución en equipo limpio y DB mutable externa al binario. A-08: navegador headed completo, recursos instalados, intervención manual y entorno gráfico WSL; no acreditar mediante headless. A-12: recorrer M01–M14 de OT-SCODE-002 según alcance integrado; mantener todos los F/T y A originales. Son precisiones de casos existentes, no resultados ni nuevos denominadores.
