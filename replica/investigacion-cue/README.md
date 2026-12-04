# Investigación de SCode: Claude Code

La copia de trabajo vigente es la que está en esta carpeta. El ZIP de Cue y las copias de ws/ se retiraron de main para evitar divergencias; pueden consultarse en el [expediente histórico](https://github.com/sconejera/SCode/tree/ed7cbe50586f16fbefdcb66feba77cc5206ccdf0/replica/investigacion-cue). El apéndice único se conserva en referencias/ y las capturas principales no se modificaron.

| Entregable | Uso |
|---|---|
| [RECON-CUE.md](RECON-CUE.md) | Línea base, superficies y brechas |
| [DELTA-PARIDAD.csv](DELTA-PARIDAD.csv) | Correspondencia requisito–caso–evidencia |
| [CASOS-REFERENCIA.md](CASOS-REFERENCIA.md) | Plan de pruebas y casos derivados |
| [HANDOFF-CODIGO.md](HANDOFF-CODIGO.md) | Condiciones para entregar implementación y auditarla |
| [GAUNTLET-LOG.md](GAUNTLET-LOG.md) | Pasadas y límites de evidencia |
| [FUENTES.csv](FUENTES.csv) | Índice de fuentes |
| [AUDITORIA-ESTATICA-CLAUDESETUP.md](AUDITORIA-ESTATICA-CLAUDESETUP.md) | Análisis limitado del instalador y observación de la interfaz |
| [Apéndice de verificación](referencias/claude-code-notes-verification.md) | Notas contrastadas con documentación |

**Distinción de evidencia:** un GET HTTP 200 de catálogo y un POST HTTP 403 de NVIDIA son observaciones de API, no evidencia de implementación ni de tool calling. En el delta vigente aparecen separados en observacion_api; las nueve capacidades de la extensión multimodelo siguen PENDIENTE como requisitos de la app. Los 117 dictámenes de paridad están ABIERTOS.
