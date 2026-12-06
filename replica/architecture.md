# Arquitectura propuesta: motor propio

**Decisión vigente de Dirección — 2026-12-06:** [OT única de recuperación y finalización](../INSTRUCCION-GENERAL-CODEX.md) y [AGENTS.md](../AGENTS.md) prevalecen sobre cualquier requisito previo incompatible. Una TUI real desde `scode`, tres perfiles iniciales (Build ejecuta todas las herramientas, Plan solo conversación, Orquestador dirige y delega para alcanzar objetivos), perfiles personalizados, ejecución directa sin autorizaciones repetitivas, una sesión de implementación y exclusivamente `main`. No crear ramas, respaldos ni worktrees; no imponer políticas de permisos. Las matrices históricas conservan sus IDs como antecedente, no reintroducen restricciones.

Decisiones de referencia, sujetas al cierre de Recon. Sin OpenCode, sin Agent SDK de Claude como motor ni otro orquestador equivalente. Se pueden utilizar bibliotecas de transporte, UI, almacenamiento, Git y pruebas. Sin acceso a servicios privados del producto de referencia.

| Capa | Responsabilidad |
|---|---|
| Núcleo independiente | Máquina de estados del turno, contexto, herramientas, cancelación, persistencia y recuperación |
| Adaptadores | Traducción entre mensajes/eventos propios y protocolos públicos de cada proveedor |
| Ejecutor local | Herramientas reales, edición, terminal y Git; ejecución directa en Build y Orquestador |
| Cliente principal | TUI única iniciada con scode; integraciones existentes no necesarias para arrancar |
| Almacenamiento | SQLite local propuesto para sesiones/metadatos; blobs versionados para checkpoints; llaves en almacén seguro del SO |
| Servicios propios | Identidad, coordinación remota y entorno de ejecución cuando sean necesarios para las funciones de referencia |

## Contratos del núcleo
- `SessionService`: crear/listar/abrir/ramificar/exportar, asociado a un workspace.
- TurnService: enviar, observar eventos y cancelar. Estados conforme al contrato operativo, sin esperas de autorización de herramientas.
- `ProviderAdapter`: capacidades declaradas, autenticación y flujo de respuesta cancelable. Normalizar texto, propuestas de herramientas, resultados, fin, error y métricas. No mezclar protocolos Chat Completions, Responses, Messages, Gemini o Bedrock como si fueran idénticos.
- ToolExecutor: resolver la llamada, ejecutar directamente según el perfil y registrar el resultado. Plan solo conversa. No añadir políticas de aprobación ni permisos.
- `CheckpointService`: restaurar conversación, archivos o ambos por separado según evidencia; tratar cambios concurrentes y preservar estado ajeno a la restauración.
- `IntegrationRegistry`: skills y configuración testables; hooks y MCP con ámbito, eventos y tratamiento de errores observados. Los clientes comparten el núcleo, no motores ocultos.

## Datos mínimos
`Workspace` → `Session` → `Turn` → `Event` y `ToolCall`; `Checkpoint` relaciona cursor de sesión y manifiesto de archivos; `ProviderProfile` conserva protocolo, endpoint, modelo y referencia a credencial, nunca la clave. Roles, soporte por plataforma, y retención se versionan con la línea base.

## Multimodelo
Perfil con proveedor, protocolo, endpoint, modelo y autenticación. Proponer NVIDIA NIM y endpoints compatibles, Ollama local y Bedrock con credenciales AWS. Hacer verificaciones reales solo con las credenciales y el presupuesto autorizados. Un API que solo responde texto no hereda llamadas a herramientas, visión ni otras capacidades. Ausencias visibles y probadas, sin cambio furtivo de proveedor. No convertir requisitos especiales de Anthropic en funciones «hechas» sin un equivalente demostrado.

## Contratos ampliados

El registro de skills y la detección de herramientas implementan, respectivamente, [skills-compat.md](skills-compat.md) y [model-capabilities.md](model-capabilities.md). No fijar soporte por nombre, asumir paridad por usar un formato común ni ocultar dependencias faltantes.

## Decisión técnica y orquestación

La elección de stack y el contrato de datos/IPC están en [technical-contracts.md](technical-contracts.md). La especificación de delegación, concurrencia y recuperación está en [multiagent-contract.md](multiagent-contract.md). Estos documentos sustituyen cualquier lectura de decisiones técnicas como pendientes de una elección de Codex; la compatibilidad del empaquetado aún debe comprobarse.

## Arquitectura vigente CLI-first
Bun ejecuta el núcleo propio; TUI única e independiente iniciada con scode. Integrar ciclo orientado a objetivos, router multimodal, aprendizaje experiencial, skills automáticas y navegador visible. Build y Orquestador ejecutan directamente; Plan solo chatea. Sin motor externo.
