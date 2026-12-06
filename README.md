# SCode CLI

**Dirección vigente (06-12-2026):** [orden única de recuperación y finalización](INSTRUCCION-GENERAL-CODEX.md). Un cliente TUI en terminal iniciado con `scode`, con Build (ejecución directa), Plan (solo chat), Orquestador (multiagente) y perfiles personalizados. Todos los proveedores configurables desde la TUI. Solo rama main; una sesión de implementación. No incorporar sistemas de autorización de herramientas. El estado actual requiere recuperación del motor y de la TUI; no se declara funcional.

Agente de ingeniería de software orientado a objetivos, CLI-first, multimodelo y multiagente, con motor propio TypeScript/Bun y Desktop opcional. La meta es paridad funcional verificable con Claude Code, con APIs de modelos configurables y detección de herramientas por modelo. No depende de Claude Code, OpenCode u otro agente como motor.

**Estado:** implementación iniciada con el bloque interno H0. Las matrices registran 117 requisitos y 117 casos de aceptación. La referencia documental de CLI es Claude Code v2.1.337. Cada superficie requiere su propia evidencia antes de acreditar paridad.

## Empezar

0. [Especificación integral vigente y diagramas](replica/SCODE-CLI-ESPECIFICACION.md), [ampliaciones y aceptación](replica/AMPLIACIONES-SCODE-CLI.md) y [OT-SCODE-002](INSTRUCCION-GENERAL-CODEX.md).
1. [Reglas de trabajo y responsabilidades](AGENTS.md)
2. [Plan y checklist](CHECKLIST.md)
3. [Instrucciones para la implementación](INSTRUCCIONES.md)
4. [Investigación de Cue y sus entregables](replica/investigacion-cue/README.md)
5. [Matriz de requisitos](replica/features.csv), [casos](replica/test-cases.csv) y [criterio de paridad](replica/parity.md)

## Diseño y verificación

- [Reconocimiento](replica/recon.md), [arquitectura](replica/architecture.md), [diseño](replica/design/components.md) y [bitácora](replica/build-log.md).
- [Compatibilidad de skills](replica/skills-compat.md) y [capacidades por modelo](replica/model-capabilities.md).
- Validación documental en PowerShell: ./scripts/verify-package.ps1 desde la raíz del repositorio. No ejecuta pruebas del producto ni llama a modelos.

El árbol actual y su README son la referencia vigente.

## Especificación de implementación

- [Stack y contratos del motor](replica/technical-contracts.md)
- [Orquestación multiagente](replica/multiagent-contract.md)
- [Estado de versiones y evidencia](replica/baseline-status.md)
- [Desglose de requisitos](replica/requirements-breakdown.md)
- [Orden de implementación](replica/IMPLEMENTATION-QUEUE.md)

Los dos ZIP históricos y la carpeta ws/ de Cue se retiraron de main para evitar usar versiones divergentes de la especificación. El [expediente anterior](https://github.com/sconejera/SCode/tree/ed7cbe50586f16fbefdcb66feba77cc5206ccdf0) permanece recuperable en el historial Git. El apéndice único y las capturas principales se conservan en la investigación vigente.

## Ruta para construir SCode

- [Plan maestro de implementación](replica/PLAN-MAESTRO-IMPLEMENTACION.md)
- [Investigación de tecnologías y protocolos](replica/investigacion-implementacion.md)
- [Contrato operativo del motor](replica/runtime-contract.md)
- [Precedencia de skills y control de paridad](replica/CONTROL-PARIDAD-Y-SKILLS.md)

[Bitácora de H0 y comandos de aceptación](replica/build-log.md#2026-12-04--ot-scode-002-h0-cli-sqlite-y-procesos).
