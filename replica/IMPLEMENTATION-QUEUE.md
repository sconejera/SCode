# Orden de implementación y cierres

Auditoría del 4 de diciembre: la documentación y los contratos se pueden corregir ahora; motor, build y paridad siguen sin existir. La siguiente orden es solo para una futura sesión autorizada.

1. Núcleo offline de sesiones, permisos y restauración: F026–F031/F041, implementar contratos y preparar casos deterministas. Entregar diff, comandos a ejecutar y pendientes; no declarar paridad.
2. Orquestación multiagente: F052–F055, con una prueba de concurrencia y una de cancelación/recuperación.
3. Adaptadores y capacidades: F098/F099, F111–F117. Usar fixtures sintéticos sin llamadas reales en el desarrollo inicial. La prueba de proveedor se hace aparte y por perfil autorizado.
4. Herramientas y skills, hooks, MCP y plugins, con las pruebas F100–F110 en paquetes sin editar.
5. CLI, escritorio e integraciones restantes. Mantener abiertas todas las brechas de versiones/plataformas y los casos agrupados aún no desglosados.
6. Paridad: Codex escribe, la Dot audita, Sebastián ejecuta y entrega evidencia. Solo entonces puede cerrarse cada requisito.

Hito 1 queda listo desde la perspectiva de diseño, no autorizado para iniciar Codex. Casos del original o de una API real no ejecutados no se marcan como fallidos ni aprobados.
