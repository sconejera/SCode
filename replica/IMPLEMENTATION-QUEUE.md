# Orden de implementación y cierres
Especificación actualizada según [SCode CLI](SCODE-CLI-ESPECIFICACION.md). No autoriza iniciar Codex. H0–H9 son bloques internos del [plan maestro](PLAN-MAESTRO-IMPLEMENTACION.md), no entregas reducidas.
1. H0: validar Bun/TypeScript, SQLite, PTY, procesos y binario independiente; preparar pruebas por plataforma.
2. H1–H3: ciclo agéntico real orientado a objetivos, permisos, journal, sesiones, checkpoints, contexto, CLI y adaptadores reales multimodelo, herramientas, Git y terminal. Fixtures offline solo para pruebas.
3. H4–H5: multiagente real, skills automáticas y experienciales, memoria, router multimodal y adjuntos, MCP/hooks/plugins.
4. H3/H6/H7: browser visible desde CLI, CLI/TUI/headless completa, Desktop opcional e integraciones. Integrar primera entrega funcional real según §9, no esperar Desktop para ejecutar CLI.
5. H8–H9: demás superficies, instaladores, actualizaciones, regresiones y paridad completa. Mantener F001–F117/T001–T117 y [ampliaciones](AMPLIACIONES-SCODE-CLI.md) abiertas hasta evidencia.
6. Por bloque: Codex escribe con autorización y prepara pruebas, La Dot audita, propietario ejecuta. Entregar diff, IDs, comandos y bloqueos; no declarar paridad por fixture o revisión documental.
