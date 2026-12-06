# SCode CLI

**Dirección vigente (06-12-2026)** [Orden de recuperación y finalización](INSTRUCCION-GENERAL-CODEX.md). `scode` abre la TUI del motor Bun. Build ejecuta herramientas, Plan conversa y Orquestador coordina subagentes con los modelos elegidos por el usuario. Los perfiles personalizados y las conexiones se gestionan desde la TUI. La auditoría independiente y la ejecución de la aceptación están pendientes.

Agente de ingeniería de software orientado a objetivos, CLI-first, multimodelo y multiagente, con motor propio TypeScript/Bun y Desktop opcional. La meta es paridad funcional verificable con Claude Code, con APIs de modelos configurables y detección de herramientas por modelo. No depende de Claude Code, OpenCode u otro agente como motor.

Las matrices conservan 117 requisitos y casos de aceptación. La referencia documental de CLI es Claude Code v2.1.337. Cada superficie requiere su propia evidencia antes de acreditar paridad.

## Empezar

Con Bun 1.4.5, `bun install --frozen-lockfile --ignore-scripts` y `bun run build:cli`. Coloca `dist/scode` o `dist/scode.exe` en `PATH` y arranca `scode` en el workspace. Usa `/connect` para configurar una conexión, `Shift+Tab` para cambiar de agente y `Ctrl+P` para buscar comandos. La CLI también conserva `--help` para automatización y diagnóstico.

0. [Especificación integral vigente y diagramas](replica/SCODE-CLI-ESPECIFICACION.md), [ampliaciones y aceptación](replica/AMPLIACIONES-SCODE-CLI.md) y [OT-SCODE-002](INSTRUCCION-GENERAL-CODEX.md).
1. [Reglas de trabajo y responsabilidades](AGENTS.md)
2. [Plan y checklist](CHECKLIST.md)
3. [Instrucciones para la implementación](INSTRUCCIONES.md)
4. [Investigación de Cue y sus entregables](replica/investigacion-cue/README.md)
5. [Matriz de requisitos](replica/features.csv), [casos](replica/test-cases.csv) y [criterio de paridad](replica/parity.md)

## Gestión de Conexiones

SCode permite conectarse a múltiples proveedores de inteligencia artificial sin necesidad de conocimientos técnicos avanzados. El sistema de gestión de conexiones ofrece una experiencia sencilla e intuitiva totalmente integrada en la interfaz de terminal (TUI).

### Sistema de Conexiones

El sistema de conexiones de SCode te permite utilizar diferentes modelos de IA de distintos proveedores en una misma sesión. Una vez configuradas, las conexiones se almacenan globalmente y están disponibles en todos tus proyectos, sesiones y perfiles.

### Proveedores Soportados

SCode es compatible con los principales proveedores de modelos de lenguaje:

- **Amazon Bedrock**: Accede a modelos como Claude, Llama, Titan y otros directamente desde tu cuenta de AWS
- **OpenAI**: Utiliza modelos GPT-3.5, GPT-4 y otros disponibles en la plataforma OpenAI
- **Anthropic**: Conecta directamente con los modelos Claude de Anthropic
- **Google Vertex AI**: Accede a modelos Gemini y otras IA de Google
- **Azure OpenAI**: Para usuarios que utilizan los servicios de Azure
- **Modelos locales**: Compatible con endpoints personalizados para modelos autohospedados

### Métodos de Autenticación

SCode ofrece varios métodos de autenticación adaptados a cada proveedor:

1. **API Key**: El método más común, simplemente introduce tu clave API cuando se te solicite
2. **Autenticación por perfil**: Para AWS (perfil nombrado o SSO) se integra con tus credenciales existentes
3. **Inicio de sesión interactivo**: Algunos proveedores ofrecen flujos de autenticación mediante navegador
4. **Variables de entorno**: Opción avanzada para usuarios que prefieren configuración basada en entorno

### Configurar Conexiones desde la TUI

Configurar una nueva conexión es muy sencillo:

1. Abre SCode con el comando `scode`
2. Pulsa `Ctrl+P` para abrir la paleta de comandos
3. Busca y selecciona "Configurar nueva conexión" o usa el comando `/connect`
4. Selecciona el proveedor que deseas configurar
5. Sigue las instrucciones en pantalla para introducir tus credenciales

**Ejemplo práctico**: Para conectar con OpenAI, simplemente selecciona "OpenAI" como proveedor y pega tu API Key cuando se te solicite. La conexión quedará guardada automáticamente.

### Cambiar de Modelo Sin Reconfigurar

Una vez que has configurado un proveedor, puedes cambiar fácilmente entre sus modelos:

1. Pulsa `Shift+Tab` para acceder al selector de agentes/perfiles
2. Selecciona el agente al que quieres asignar un modelo diferente (Build, Plan, Orquestador o perfiles personalizados)
3. En el menú de configuración del agente, selecciona un modelo diferente del mismo proveedor

Esto te permite, por ejemplo, usar GPT-4 para tareas complejas y GPT-3.5 para tareas más simples sin tener que reconfigurar la conexión completa.

### Almacenamiento Global de Conexiones

Todas las conexiones que configures se almacenan de manera segura y global:

- Las credenciales se guardan cifradas en tu sistema
- Las conexiones están disponibles en todos tus proyectos
- No necesitas volver a configurarlas cada vez que abras SCode
- Puedes gestionar, editar o eliminar tus conexiones desde cualquier momento

### Compatibilidad Multiplataforma

El sistema de conexiones funciona de igual manera en todas las plataformas soportadas:

- **Windows**: Integración con el administrador de credenciales de Windows
- **macOS**: Uso del llavero del sistema para almacenar credenciales de forma segura
- **Linux**: Almacenamiento cifrado siguiendo las mejores prácticas del sistema

Las conexiones configuradas en una plataforma estarán disponibles si usas SCode en otra plataforma, siempre que utilices el mismo directorio de configuración.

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

**Principio central de SCode:** el usuario establece un objetivo y elige la IA. El motor agéntico propio mantiene el objetivo, consulta al modelo, ejecuta herramientas reales, incorpora resultados, evalúa el avance y repite hasta cumplir el objetivo, recibir cancelación o encontrar un impedimento real. No es un modo opcional ni una sucesión de comandos aislados. Build ejecuta directamente, Plan solo conversa y Orquestador coordina subagentes reales. Todo en una única TUI iniciada con `scode`. No introducir requisitos, funcionalidades ni políticas de aprobación de herramientas no solicitadas. Una sesión de implementación, exclusivamente main.

**Elección de modelos de subagentes:** el propio Orquestador identifica los roles necesarios para el objetivo, presenta los subagentes propuestos y pregunta al usuario qué proveedor y modelo de IA quiere asignar a cada uno desde la misma TUI. El usuario elige entre sus conexiones y modelos compatibles, incluidos modelos propios mediante endpoints compatibles. No asignar ni sustituir modelos por cuenta propia. Tras recibir la elección, Orquestador delega, coordina, integra resultados y continúa hacia el objetivo. Si incorpora otro subagente, pregunta qué modelo desea asignarle; conserva las asignaciones existentes. La elección de modelo es configuración, no una confirmación de ejecución por herramienta.

**Configuración global del cliente:** integrar un menú de ajustes y conexiones globales accesible desde la TUI de `scode`. Un usuario sin conocimientos técnicos debe poder seleccionar un proveedor y conectarlo introduciendo su API Key, o iniciar sesión mediante Auth0 (cuando sea el mecanismo utilizado por ese proveedor) o SSO, según las opciones que realmente admita el proveedor. Usar el flujo oficial de autenticación correspondiente; no exigir edición manual de JSON, variables de entorno ni comandos separados para el uso normal. Persistir y reutilizar las conexiones globales entre proyectos, sesiones, perfiles y subagentes. Mostrar conexiones y modelos disponibles, permitir añadir, editar o retirar conexiones y seleccionar modelo desde el cliente. Mantener configuración de endpoint, protocolo, catálogo o ID manual para modelos propios y proveedores compatibles; conservar Bedrock mediante perfil AWS/SSO o API Key. Ningún proveedor, cuenta o modelo obligatorio. Auth0 no es un requisito universal ni debe implantarse como servicio obligatorio de SCode.
