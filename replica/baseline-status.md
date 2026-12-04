# Línea base y cierre de evidencia

La CLI de referencia se ancla en [Claude Code v2.1.337](https://github.com/anthropics/claude-code/releases/tag/v2.1.337), commit b7726e05be241ee866a4f396997003165854854e. Es una referencia documental; no equivale a una captura de cada comando. La captura de Claude en Windows del expediente de Cue no certifica funciones de Claude Code ni la versión de su superficie Code.

| Superficie | Estado | Evidencia para cerrar |
|---|---|---|
| CLI/TUI y headless | Referencia fijada; ejecución pendiente | claude --version, salidas de ayuda y comandos por SO y perfil, fixtures fechadas |
| Escritorio | Observación limitada de interfaz; build/superficie Code no acreditados | versión de la app y canal, Windows/macOS y modos/plan, pruebas de preview, navegador, terminal, diff y revisión |
| VS Code y JetBrains | Pendiente | versión de extensión y host por IDE, funciones activadas y resultados separados |
| Web, móvil y remoto | Pendiente | fecha del servicio/build cuando sea visible, plan, rol, flags y sesión de ensayo separada |
| CI/SDK/integraciones administrativas | Pendiente | versión de SDK/acción o fecha del servicio, identidad y política efectiva/vista por rol |
| NVIDIA NIM hosted | Catálogo 200; sondeo 403 | Con autorización posterior: acceder al deployment y completar llamada estructurada + retorno; 403 no es falta de soporte |

La Dot incorpora evidencia documental y audita el código. Sebastián ejecuta pruebas de referencia y paridad y aporta salidas saneadas. No iniciar sondeos, depender de una versión no verificada ni cerrar por analogía. Resto de endpoints y modelos: contratos documentados no equivalen a resultado observado.
