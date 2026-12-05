# Arquitectura propuesta: motor propio

Decisiones de referencia, sujetas al cierre de Recon. Sin OpenCode, sin Agent SDK de Claude como motor ni otro orquestador equivalente. Se pueden utilizar bibliotecas de transporte, UI, almacenamiento, Git y pruebas. Sin acceso a servicios privados del producto de referencia.

| Capa | Responsabilidad |
|---|---|
| Núcleo independiente | Máquina de estados del turno, contexto, herramientas, cancelación, persistencia y recuperación |
| Adaptadores | Traducción entre mensajes/eventos propios y protocolos públicos de cada proveedor |
| Ejecutor local | Herramientas confinadas al proyecto, permisos, edición, terminal y Git |
| Clientes | CLI/TUI y escritorio Windows; después integraciones de IDE, remoto, web y móvil |
| Almacenamiento | SQLite local propuesto para sesiones/metadatos; blobs versionados para checkpoints; llaves en almacén seguro del SO |
| Servicios propios | Identidad, coordinación remota y entorno de ejecución cuando sean necesarios para las funciones de referencia |

## Contratos del núcleo
- `SessionService`: crear/listar/abrir/ramificar/exportar, asociado a un workspace.
- `TurnService`: enviar, observar eventos, responder permiso y cancelar. Estados mínimos propuestos: preparado, activo, esperando permiso, cancelado, completado, error. Separar confirmación del usuario de sugerencia del modelo.
- `ProviderAdapter`: capacidades declaradas, autenticación y flujo de respuesta cancelable. Normalizar texto, propuestas de herramientas, resultados, fin, error y métricas. No mezclar protocolos Chat Completions, Responses, Messages, Gemini o Bedrock como si fueran idénticos.
- `ToolExecutor`: resolver proyecto, validar entrada, consultar política y registrar el resultado. Control local de permisos; texto del repositorio o del modelo no concede autoridad. Cancelación y resultado idempotente cuando aplique.
- `CheckpointService`: restaurar conversación, archivos o ambos por separado según evidencia; tratar cambios concurrentes y preservar estado ajeno a la restauración.
- `IntegrationRegistry`: skills y configuración testables; hooks y MCP con ámbito, eventos y tratamiento de errores observados. Los clientes comparten el núcleo, no motores ocultos.

## Datos mínimos
`Workspace` → `Session` → `Turn` → `Event` y `ToolCall`; `Checkpoint` relaciona cursor de sesión y manifiesto de archivos; `PermissionDecision` registra regla, ámbito y decisión; `ProviderProfile` conserva protocolo, endpoint, modelo y referencia a credencial, nunca la clave. Roles, soporte por plataforma, y retención se versionan con la línea base.

## Multimodelo
Perfil con proveedor, protocolo, endpoint, modelo y autenticación. Proponer NVIDIA NIM y endpoints compatibles, Ollama local y Bedrock con credenciales AWS. Hacer verificaciones reales solo con las credenciales y el presupuesto autorizados. Un API que solo responde texto no hereda llamadas a herramientas, visión ni otras capacidades. Ausencias visibles y probadas, sin cambio furtivo de proveedor. No convertir requisitos especiales de Anthropic en funciones «hechas» sin un equivalente demostrado.

## Contratos ampliados

El registro de skills y la detección de herramientas implementan, respectivamente, [skills-compat.md](skills-compat.md) y [model-capabilities.md](model-capabilities.md). No fijar soporte por nombre, asumir paridad por usar un formato común ni ocultar dependencias faltantes.

## Decisión técnica y orquestación

La elección de stack y el contrato de datos/IPC están en [technical-contracts.md](technical-contracts.md). La especificación de delegación, concurrencia y recuperación está en [multiagent-contract.md](multiagent-contract.md). Estos documentos sustituyen cualquier lectura de decisiones técnicas como pendientes de una elección de Codex; la compatibilidad del empaquetado aún debe comprobarse.

## Arquitectura vigente CLI-first
Ver [especificación integral y diagramas](SCODE-CLI-ESPECIFICACION.md). Bun ejecuta el núcleo; CLI independiente, Desktop opcional cliente del mismo motor. El ciclo orientado a objetivos, router multimodal, aprendizaje experiencial, skills automáticas y navegador visible amplían los contratos anteriores. No dependen de un motor externo.
