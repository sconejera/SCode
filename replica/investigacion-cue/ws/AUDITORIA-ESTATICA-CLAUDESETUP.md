# Auditoría de `ClaudeSetup.exe`: análisis estático y comprobación local

**Fecha:** 4 de diciembre de 2026  
**Muestra:** `ClaudeSetup.exe` adjunto  
**SHA-256:** `879816ddd31d5ee0fd0955e38e60ee6679a27ddc30c38a732fee5dc45597b11c`  
**Conclusión sobre ejecución:** no se ejecutó `ClaudeSetup.exe`. El usuario proporcionó la ruta del paquete instalado y confirmó que Claude estaba abierto; se observó la interfaz. El único prompt sintético autorizado quedó visible como mensaje en cola dentro de una conversación preexistente; después dejó de verse la cola. No se inspeccionó deliberadamente el historial para determinar si fue cancelado o enviado; no se verificó una respuesta ni consumo de cuota.

## Resumen ejecutivo

La muestra es un PE64 GUI para Windows x86-64, compilado con Go 1.25.14 y metadatos de producto `Claude Setup` / `Anthropic, PBC`. Las rutinas y cadenas identificables describen un bootstrapper: consulta de versiones y descarga de paquetes, rutas de instalación MSIX y Squirrel, manejo de proxy, elevación condicional, desinstalación, limpieza/migración, reparación, gestión de procesos y una interfaz localizada.

La atribución funcional es sólida para varias familias porque coinciden nombres de rutinas, recursos, mensajes de interfaz y APIs de Windows. No es una reconstrucción del flujo ejecutable completo: el archivo se enlazó con `-s -w` (símbolos/debug reducidos), `go tool nm` informó `no symbols` y `go tool objdump` no encontró una tabla `runtime.pclntab` utilizable. No se pudo generar pseudocódigo fuente fiable ni demostrar qué ramas se ejecutarían en una instalación concreta.

Las consultas iniciales de solo lectura en el PC no encontraron una instalación identificable en las ubicaciones habituales. Después, el dueño proporcionó la ruta exacta del paquete instalado y confirmó que Claude estaba abierto; se observó la interfaz, con límites descritos abajo. `Get-AppxPackage -AllUsers` devolvió **Acceso denegado** y no se elevaron permisos. La frase anterior sobre no haber hecho pruebas dinámicas se actualiza en las secciones posteriores.

No se halló un contenedor de instalación válido dentro del archivo ni un paquete de Claude extraíble. Los recursos PE contienen iconos, información de versión y manifiesto. El bloque de firma contiene un certificado cuyo sujeto declara `Anthropic, PBC` y una cadena DigiCert; no se verificó criptográficamente el digest Authenticode contra el PE ni su validez/revocación actual.

## Alcance y límites operativos

- Se examinó estáticamente el archivo adjunto: cabeceras PE, recursos, metadatos Go, cadenas y certificado embebido. El instalador no se ejecutó, cargó, emuló ni modificó.
- No se visitaron manualmente URL encontradas en el binario; no se usaron credenciales ni se iniciaron servicios por cuenta propia.
- La autorización para observar la aplicación instalada, incluso si pudiera conectarse, se usó después de que el dueño proporcionó la ruta exacta y confirmó que Claude estaba abierto. No se ejecutó el instalador.
- Consultas locales realizadas en modo lectura: proceso `Claude`/`ClaudeSetup`; paquetes AppX/MSIX por nombre en el usuario actual; claves de desinstalación HKCU/HKLM; `App Paths`; `PATH`; accesos directos y ubicaciones comunes de AppData/Program Files. Resultado: ninguna coincidencia visible. **Esto no demuestra la ausencia absoluta** de una copia en una ruta no estándar o en otro usuario.
- `Get-AppxPackage -AllUsers` devolvió `UnauthorizedAccessException / Acceso denegado`. No se solicitó ni se usó elevación.
- No se realizó una búsqueda recursiva de todo el perfil o disco ni se ejecutó un `Claude.exe` desconocido.
- La carpeta destino indicada existía y el archivo objetivo no existía antes de esta escritura. No se modificaron los seis entregables anteriores.

## Identidad y estructura observadas

| Propiedad | Observación |
|---|---|
| Tamaño | 7.932.064 bytes |
| SHA-256 | `879816ddd31d5ee0fd0955e38e60ee6679a27ddc30c38a732fee5dc45597b11c` |
| Formato | PE32+ / Windows x86-64, aplicación GUI |
| Secciones PE | 9: `.text`, `.rdata`, `.data`, `.pdata`, `.xdata`, `.idata`, `.reloc`, `.symtab`, `.rsrc` |
| Entry point | RVA `0x7c6e0`; ImageBase `0x140000000` |
| Subsistema | Windows GUI (`0x2`) |
| Timestamp PE | `0`; no sirve como fecha de compilación |
| Version resource | `FileVersion`/`ProductVersion` `1.0.0.0`; `ProductName=Claude`; `FileDescription=Claude Setup`; `CompanyName=Anthropic, PBC`; copyright `2025 Anthropic PBC` |
| Build Go | `go1.25.14`, `GOOS=windows`, `GOARCH=amd64`, `CGO_ENABLED=0` |
| Módulo embebido | `github.com/anthropics/win32-bootstrapper` |
| Dependencias declaradas | `github.com/anthropics/win-httpproxy` (`v0.0.0`) y `golang.org/x/sys v0.40.0` |
| Build ID | `main.commit=8de9990d09702d40816f7eba4cbf8cdb52d52f5b` (no contrastado con repositorio/release) |

El PE declara `HIGH_ENTROPY_VA`, `DYNAMIC_BASE`, `NX_COMPAT` y `TERMINAL_SERVICE_AWARE`. Son propiedades declaradas en cabecera; no se probaron en Windows.

### Manifiesto y privilegios

El directorio de recursos está en RVA `0x7bd000`; el manifiesto PE tipo `24`, ID `1`, idioma `1033`, está en offset de archivo `0x78da40`. Declara `requestedExecutionLevel level="asInvoker" uiAccess="false"`, DPI-aware `true` y `system`, y cuatro IDs `supportedOS`. Indica que el ejecutable no solicita elevación al iniciarse según el manifiesto. El código también contiene nombres como `runElevated`, `runElevatedSelf`, `selfElevateUninstall`, `ShellExecuteEx` y `showElevationRetryPrompt`, por lo que podrían existir rutas posteriores de elevación.

### Recursos y empaquetado

El directorio de recursos (RVA `0x7bd000`, tamaño `0x2d278`) contiene 17 hojas: 14 `RT_ICON` (IDs 1–14), un grupo de iconos, una versión y un manifiesto. El icono ID 1 empieza con firma PNG y declara 256×256; los otros son variantes bitmap. No se identificó un ejecutable o paquete de Claude dentro de estos recursos.

La biblioteca estándar de Python determinó que el archivo no es ZIP válido; no hay registro central ZIP ni firmas reconocibles de CAB (`MSCF`), 7z o instaladores NSIS/Inno. Aparecen dos bytes mágicos `PK\x03\x04` aislados, pero sin estructura ZIP verificable; no se extrajeron. El directorio PE `Security` comienza en offset `0x78e000` y mide `0x28a0` bytes, terminando al final del archivo.

## Mapa técnico de funcionalidades identificables

La confianza indica atribución del propósito a partir de nombres de rutinas y artefactos, no confirma que la función se ejecute. “Alta” significa señales coincidentes; “media” indica principalmente nombres/cadenas sin grafo de llamadas recuperado.

| Funcionalidad | Evidencia estática | Lectura técnica y confianza |
|---|---|---|
| **Arranque, argumentos y modalidades** | Opciones `--all-users`, `--exe`, `--msix`, `--local-msix`, `--msix-path`, `--uninstall`, `--log-path`, `--lang`, `--finish-after`, `--from-app`, `--asked-by`, `--runtime`. Mensaje localizado indica que `--exe` y `--msix` no pueden usarse juntos. | Hay modalidades de instalación/desinstalación, idioma, ruta local MSIX y logs; algunas opciones parecen integración con otro lanzador. **Alta** para presencia; **media** para semántica completa. |
| **Detección del sistema/requisitos** | `detectArch`, `detectWindowsVersion`, `checkPrereqs`, `detectSMode`, `detectElevation`, `detectSideloading`, `blockedByPolicy`. Mensajes mencionan políticas que impiden instalar apps fuera de Microsoft Store. | Parece detectar arquitectura, Windows, modo S y políticas antes de seleccionar la instalación o mostrar error. **Alta** para intención; resultado en el equipo no verificado. |
| **Consulta de versión y selección de paquete** | `fetchLatestVersion`, `parseLatestVersion`, `latestAssetURL`, `fetchLatestAsset`, `fetchLatestAssetFrom`, `fetchDesktopAsset`, `parseDesktopAsset`, `fetchLatestSquirrelAsset`, `constructSquirrelURL`. Prefijos URL en offsets `0x3ffdfe` y `0x400ffb`: `https://api.anthropic.com/api/desktop/win32` y `https://releases.claude.com/api/desktop/win32`; aparece además `downloads.claude.ai`. | Los nombres sugieren consulta de versión/índice y selección de paquete. Algunas cadenas se concatenan con bytes contiguos, así que las URL se informan como prefijos observados, no como direcciones completas invocadas. **Alta** para familia de funciones; **media** para endpoint/flujo exacto. |
| **Descarga, reintentos y progreso** | `downloadFile`, `downloadFileOnce`, `retryHTTP`, `httpGet`, `formatDownloadProgress`; mensajes `downloading`, `downloadingProgress`, `downloadFailed`, `checkingVersion`; Go `net/http`, TLS y HTTP/2. | Hay código previsto para descargar, reintentar y presentar progreso. **Alta** para intención; tamaños, integridad, destino y momento de descarga no comprobados. |
| **Proxy del sistema/entorno** | Módulo `win-httpproxy`: `GetIEProxyConfigForCurrentUser`, `GetProxyForURL`, `ParseProxyServer`; `systemProxyFunc`, `parseProxyURL`; cadenas `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `WinHttpGetIEProxyConfigForCurrentUser`. | Hay soporte aparente para proxy de Windows/usuario y variables de entorno. **Alta** en presencia del código/módulo; precedencia en runtime desconocida. |
| **Problemas o interceptación de proxy** | `checkForProxyInterception`, `certSHA256`, `isProxyBlockStatus`, `proxyInterceptedErr`, `preferProxyError`, `proxyRemediation`. | Los nombres sugieren detección de bloqueos/interceptación TLS y mensajes de solución. **Media-alta** para intención; no se verificó eficacia ni certificados/estados aceptados. |
| **Instalación MSIX/AppX** | `installViaMSIX`, `installMSIXPackage`, `addAppxPackage`, `awaitDeploymentOperation`, `getPackageInfo`, `extractFamilyNameFromMSIX`, `iteratePackages`, `readCatalog`, `waitForDeploymentLogs`; cadenas `AppxManifest.xml`, `ProvisionPackageForAllUsersAsync`, `IPackageManager2`, `AddPackage`. | Parece usar APIs de despliegue Windows para agregar/provisionar MSIX y esperar el resultado. **Alta** para ruta identificable; no se comprobó qué API se elige ni si se instala para todos los usuarios. |
| **Política de sideloading y errores** | `detectSideloadingPolicy`, `readSideloadingValues`, `sideloadingOffByPolicy`, `isSideloadingRefused`, `showSideloadingError`, `deploymentError`, `readDeploymentEvents`, `getDeploymentErrorText`, `explainDeployment`. | Parece inspeccionar políticas y traducir eventos/errores de Windows para el usuario/administrador. **Alta** para manejo previsto; no se probó qué datos lee de los logs. |
| **Ruta Squirrel / EXE** | `installViaSquirrel`, `offerSquirrel`, `fetchLatestSquirrelAsset`, `constructSquirrelURL`, `uninstallSquirrel`, `reopenSquirrelClaude`; cadenas `Squirrel`, `Update.exe`, `AnthropicClaude\\claude.exe`. | Se conserva una ruta Squirrel de instalación/desinstalación que podría servir de alternativa/fallback. **Alta** para presencia de la ruta; condición de selección desconocida. |
| **Elevación / todos los usuarios** | `detectElevation`, `runElevated`, `runElevatedSelf`, `selfElevateUninstall`, `launchDeElevated`, `elevatedArgs`, `ShellExecuteEx`; opción `--all-users`; manifiesto `asInvoker`. | Puede solicitar elevación después del inicio para operaciones que la requieran, pese a no solicitarla al arrancar. **Alta** para presencia de ruta; no se mostró ningún prompt ni operación elevada. |
| **Desinstalación y datos** | `runUninstall`, `uninstallMSIXPackage`, `uninstallMSIXPackageElevated`, `uninstallSquirrel`, `removeWithPreserveDataFallback`, `logPreservingRemovalOutcome`; opción `--uninstall`. | Hay rutas de retirada MSIX/Squirrel y función cuyo nombre menciona fallback de preservación de datos. **Alta** para intención; datos borrados/preservados desconocidos. |
| **Limpieza/migración de versiones anteriores** | `removeOldPackages`, `removeAllWithin`, `removeSquirrelEntryPoints`, `sweepSquirrelEntryPoints`, `sweepSquirrelLinks`, `sweepSquirrelPin`, `sweepSquirrelRunValue`, `sweepSquirrelVerb`, `linkNamesSquirrelClaude`, `namesSquirrelClaude`. | Hay rutinas de limpieza/migración de puntos de entrada Squirrel, enlaces y valores de registro. **Media-alta**; claves/rutas/reglas exactas no recuperadas; no se afirma que borre datos del usuario. |
| **Gestión de procesos Claude** | `claudeProcessRunning`, `forEachClaudeProcess`, `killClaudeProcesses`, `killMSIXClaude`, `killRunningClaude`, `findStartingClaude`, `openInstalledClaude`, `reopenSquirrelClaude`; cadena “the Claude that was running has been closed”. | Parece detectar/cerrar procesos antes de ciertos cambios y luego abrir/reabrir la aplicación o comprobar el arranque. **Alta** para intención; los posibles cierres de procesos deben verificarse en ensayo antes de ejecutar. |
| **Reparación de instalación atascada** | `repairWedgedInstall`, `wedgedRepairEligible`, `wedgedRepairPackageManager`, `finishMove`, `finishLater`, `updateThenFinishLater`, `waitForEnd`. | Hay una ruta de reparación/terminación diferida para instalaciones consideradas atascadas o pendientes. **Media**; criterios y archivos afectados no verificados. |
| **Conflictos de servicio** | `detectConflictingService`, `removeConflictingService`; cadena `CoworkVMService`; APIs de servicio Windows en cadenas. | Podría detectar y retirar un servicio conflictivo. **Media-baja**: no se sabe qué servicio, cuándo ni qué acción se toma. No se ejecutó. |
| **GUI, progreso y localización** | `ProgressWindow`, `ShowProgressWindow`, `progressWndProcFunc`, `barWndProcFunc`, `chooseLanguage`, `setLanguage`, `l10n`, `i18n/es-419.json`; 35 etiquetas, incluidas `es-419`, `es-ES`, `en-US`, `fr-FR`, `ja-JP`, `ko-KR`, `zh-Hans`, `zh-Hant`. | Interfaz nativa de Windows con progreso/errores y traducciones. **Alta** por funciones, recursos y cadenas; no se observaron pantallas. |
| **Logs y ayuda** | `initLog`, `logSystemInfo`, `logDeploymentTime`, `showErrorAndOpenLog`, `showErrorWithLog`, `--log-path`, `ClaudeSetup.log`; URLs de ayuda `https://support.claude.com/articles/12622703` y `https://support.claude.com/en/articles/12622667-enterprise-configuration`. | Hay manejo de logs y mensajes para compartirlos/abrir ayuda. **Alta** para capacidad prevista; contenido/ubicación/retención de logs no medidos. |
| **Verificación de firma del paquete** | `verifyInstallerSignature`, `installerSignerTrusted`, `getSignerCertBytes`, `getSignerSubject`, `WinVerifyTrust`. | Contiene lógica nombrada para verificar firma o identidad de un instalador/paquete. **Media-alta** en intención; flujo exacto no reconstruido. Se distingue de la firma de este `ClaudeSetup.exe`. |

## Firma digital y confianza

El directorio PE `Security` señala offset `0x78e000`, tamaño `0x28a0` (10.400 bytes). La cabecera `WIN_CERTIFICATE` indica revisión `0x0200` y tipo `0x0002` (PKCS#7). OpenSSL pudo leer sus certificados sin red; el certificado de firma declara sujeto `Anthropic, PBC`, emisor `DigiCert Trusted G4 Code Signing RSA4096 SHA384 2021 CA1`. También hay certificados DigiCert raíz y de timestamp.

Esto confirma presencia y metadatos nominales del bloque Authenticode, no su validez actual. No se comprobó el digest Authenticode contra el PE ni confianza de la cadena en el almacén de Windows; no se consultó CRL/OCSP ni reputación externa. No es un veredicto de autenticidad o malware.

## Revisión local de disponibilidad y pruebas dinámicas

**Resultado: hubo observación dinámica limitada de la aplicación instalada; el instalador no se ejecutó.** En las consultas iniciales de solo lectura en `C:\Users\seb69` no se localizó proceso `Claude`/`ClaudeSetup`, paquete Claude/Anthropic del usuario actual, entrada de desinstalación, `App Paths`, comando en `PATH`, acceso directo o ejecutable en ubicaciones habituales de AppData/Program Files. Después el usuario indicó la ruta exacta del paquete y confirmó que la ventana estaba abierta; la observación de esa interfaz se describe más abajo. No se recorrió todo el disco.

La consulta `Get-AppxPackage -AllUsers` falló con `Acceso denegado`; no se intentó elevar permisos. Esa limitación no contradice la ruta exacta que el dueño proporcionó después ni la observación de la aplicación ya abierta. No se ejecutó ningún binario arbitrario encontrado por búsqueda.

El dueño autorizó abrir y observar Claude aunque la aplicación pudiera conectarse. No se ejecutó `ClaudeSetup.exe` ni se cambió firewall o configuración de red. En una muestra de 10 segundos posterior al intento sintético no se observaron conexiones TCP atribuibles a los PID de Claude/Cowork; esto no permite concluir que no hubiera tráfico antes o fuera de esa muestra.

## Evaluación de seguridad: hechos, riesgos e hipótesis

### Hechos observados

- PE x86-64 con runtime Go; la tabla de importación directa enumera `kernel32.dll`, incluyendo `LoadLibraryW`, `LoadLibraryExW` y `GetProcAddress`. APIs adicionales pueden resolverse dinámicamente.
- Los nombres/cadenas señalan operaciones previstas de red/descarga, despliegue de paquetes, elevación, manejo de procesos, servicios, registro/atajos y logs.
- El manifiesto declara `asInvoker`; existen nombres de rutinas de elevación.
- El bloque PKCS#7 contiene certificados con identidad nominal Anthropic/DigiCert, sin validación criptográfica completa.
- No se identificó paquete de aplicación extraíble ni se ejecutó el archivo.

### Riesgos que requerirían prueba dinámica controlada

- Descarga de paquetes: endpoints finales, validación de contenido, reintentos y destino no confirmados.
- Elevación, instalación/remoción, limpieza de entradas antiguas y gestión de servicios pueden modificar Windows; los cambios precisos no se comprobaron.
- La terminación de procesos Claude aparece como capacidad probable; condiciones desconocidas.
- Los logs podrían incluir datos del sistema/despliegue; su contenido real no se pudo medir.

Estos elementos no son por sí solos evidencia de actividad maliciosa. Tampoco la firma nominal o la marca bastan para declarar el archivo seguro.

## Límites de ingeniería inversa

1. **Sin decompilación fuente completa:** `-s -w` reduce símbolos/debug; `go tool nm` no obtuvo símbolos y `go tool objdump` no encontró `runtime.pclntab`. Se recuperaron nombres/cadenas, no pseudocódigo ni grafo de llamadas completo.
2. **Los nombres no prueban alcanzabilidad:** una rutina llamada `removeConflictingService` no demuestra que se ejecute en cada instalación ni con qué parámetros.
3. **Sin ejecución:** no se verificaron llamadas API, archivos/registro modificados, elevación, tráfico, selección de modalidad ni resultados.
4. **Sin conexión externa:** URLs registradas solo como cadenas; no se comprobó contenido, TLS, versionado o reputación.
5. **Firma no validada completamente:** solo se parseó el bloque PKCS#7 sin conexión.
6. **Extracción estructural:** no se encontró contenedor válido ni payload extraíble en los recursos PE; esto no demuestra que no haya datos comprimidos como parte del código.

## Procedimiento y herramientas

Análisis estático: `file`, `stat`, `sha256sum`, `objdump -x`, `strings -a`, `strings -el`, `go version -m`, `go tool nm`, `go tool objdump`, parser PE/recursos en Python, `openssl pkcs7 -print_certs` y validación ZIP con la biblioteca estándar de Python. Ninguna herramienta ejecutó el PE.

Comprobación local: `Get-Process`, `Get-AppxPackage` (usuario actual y consulta global que devolvió acceso denegado), consulta de claves de desinstalación HKCU/HKLM, `App Paths`, `PATH`, accesos directos y rutas comunes de instalación. Operaciones de solo lectura.

## Cierre

La evidencia estática respalda que `ClaudeSetup.exe` es un bootstrapper Go con rutas MSIX/Squirrel, consulta/descarga de paquetes, soporte proxy, elevación condicional, desinstalación/migración, reparación, manejo de procesos y GUI localizada. Las funciones más sensibles son elevación, descarga/validación de paquetes, cambios de instalación/registro y cierre de procesos; solo deberían verificarse en una VM o equipo de ensayo con red bloqueada y datos sintéticos.

La comprobación inicial en scone no encontró una instalación ejecutable identificable. Después, el usuario facilitó la ruta del paquete instalado y confirmó que Claude estaba abierto; la observación dinámica limitada se documenta en las secciones siguientes. El instalador nunca se ejecutó.


## Actualización dinámica — paquete instalado y resultado de lanzamiento (4 de diciembre de 2026)

### Evidencia estática nueva del paquete en WindowsApps

La ruta indicada por el dueño existe: `C:\Program Files\WindowsApps\Claude_18.19841.1.0_x64__pzs8sxrjxfjjc`. Se leyó `AppxManifest.xml` y metadatos de archivos; no se ejecutaron al hacerlo.

- El manifiesto declara `Application Id="Claude"`, ejecutable `app\Claude.exe`, `EntryPoint="Windows.FullTrustApplication"` y capability `internetClient`.
- El paquete enumera también `app\resources\cowork-svc.exe`, `claude-ssh-askpass.exe`, `claude-ssh-proxy.exe` y `claude-make-data-folder.exe`; son entradas del manifiesto, no prueba de que se iniciaran.
- El manifiesto contiene declaraciones `desktop2:FirewallRules` para `app\Claude.exe` y `cowork-svc.exe`; no se cambiaron reglas del Firewall.
- `Claude.exe` declara `ProductName=Claude`, `FileVersion=18.19841.1`, `CompanyName=Anthropic`; SHA-256: `B26A3D7D0DFA4EFC908638AF7133949825E77EF859F55CCD7EB552A487C79CD7`.
- La capability `internetClient` acredita que el paquete declara capacidad de red, no que una conexión específica se haya realizado. El dueño autorizó después observar la aplicación abierta aunque pudiera conectarse; las observaciones de red acotadas se registran en la sección dinámica.

### Intentos dinámicos y resultado observado

1. **Inicio directo** de `app\Claude.exe` con `--new-window`: `Start-Process` devolvió `Acceso denegado`; no entregó PID. No se elevó ni se cambiaron permisos/ACL.
2. **Activación registrada de Windows**: `Get-StartApps` no devolvió un AppID de Claude. A partir del manifiesto y el identificador de familia del paquete se intentó una sola vez `shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude`, mediante `explorer.exe`, sin elevar. La operación terminó como job con estado `failed`, código de salida `3` y **sin salida de consola**; no se infiere de ese código una causa más específica.
3. En esa fase temprana, después del intento, una consulta de solo lectura con `Get-Process -Name Claude,ClaudeSetup` no encontró esos procesos. No se obtuvo PID/ventana y la consulta de conexiones asociadas no mostró conexiones de Claude.
4. En esa fase temprana no se obtuvo una pantalla ni apareció un prompt de login/consentimiento observable. El usuario abrió la aplicación más tarde; esa observación posterior figura abajo.

**Separación:** los puntos del manifiesto/versionado son evidencia estática del paquete. Las dos llamadas de inicio tempranas no produjeron una ventana; posteriormente se observó la aplicación que el usuario había abierto, según las secciones siguientes. No se ejecutó `ClaudeSetup.exe`.

### Estado y siguiente paso requerido

La aplicación estaba presente como carpeta de paquete, pero el acceso directo del ejecutable fue denegado y la activación normal temprana no produjo una ventana. El dueño resolvió esa dependencia al proporcionar la ruta exacta y confirmar que Claude estaba abierto; la observación posterior se documenta abajo. No se hicieron acciones de cuenta.


## Observación dinámica de la ventana abierta — 4 de diciembre de 2026

Se inspeccionó la ventana ya abierta, sin volver a lanzar Claude. La captura con `PrintWindow` fue exitosa (ventana 1936 × 1048); se adjunta como [captura de la pantalla principal de Claude](Claude-App-Window-2026-12-04.png).

- La pantalla inicial muestra el saludo “Buenas noches, ¿qué tal?”, el cuadro “¿En qué puedo ayudarte hoy?”, modos **Chat** y **Cowork**, selector **Sonnet 5.5 / Medio**, y accesos **Escribir**, **Aprender**, **Programar**, **Vida diaria** y **Elección de Claude**. La navegación visible incluye **Nuevo**, **Buscar**, **Proyectos**, **Artefactos** y **Plugins**; la lista de conversaciones del usuario quedó sin abrir.
- La interfaz indica **Plan Free** y ofrece “Mejorar plan”; no presenta en esa pantalla una estimación del consumo de cuota por mensaje. Que el control de Chat/Cowork o las plantillas estén visibles no demuestra su funcionamiento.
- Se observaron siete procesos `claude` y un proceso `cowork-svc`; en la instantánea consultada no había conexiones TCP atribuidas a esos PID. Esto no demuestra que la app no haya tenido tráfico antes o fuera de esa instantánea.
- En el primer intento de foco Windows rechazó `SetForegroundWindow`; `PrintWindow` permitió capturar la pantalla inicial. El árbol UI Automation no expuso controles del área principal (`0` en la consulta). Más tarde `SetForegroundWindow` sí pudo traer Claude al frente para retirar la cola; se hizo un clic en la ubicación estimada de su control de cierre, sin poder verificar si canceló el mensaje o si este ya se había procesado.
- El dueño autorizó el texto sintético de una línea. El intento posterior apareció en cola dentro de una conversación preexistente; la cola dejó de verse y el recorte del composer muestra un campo vacío, pero no se inspeccionó la conversación para determinar si el texto se canceló o se envió. No se atribuye respuesta ni consumo de cuota, y no se repitió el prompt. La captura completa que mostraba parte de esa conversación se eliminó; no se usó su contenido. Generación de respuesta al prompt, uso de cuota, Cowork, búsqueda, proyectos, artefactos, plugins, audio y otras funciones siguen **sin prueba dinámica**.

## Marco de proceso suplementario: `replica-skill` (no oficial)

A petición del dueño, el proyecto incorpora criterios del README público de [`Jakeschincariol/replica-skill`](https://github.com/Jakeschincariol/replica-skill/blob/77c9436fb3d18c3d58169efb8caf4fe906b0dc51/README.md), fijado al commit `77c9436fb3d18c3d58169efb8caf4fe906b0dc51`, con fecha `2026-10-03T12:07:14Z`; el mensaje del commit lo etiqueta `The Replica skill: 11 Claude skills, v1.0`. Fuente consultada el `2026-12-04`. **Es un marco metodológico externo, no una especificación oficial de Claude Code ni evidencia sobre la aplicación auditada.** Se consultó el README fijado; no se instalaron skills, no se copió código y no se ejecutó ninguna herramienta del repositorio.

### Principios aplicados

- Clean-room: documentar y, si se autoriza en el futuro, reproducir funciones y flujos observables con código, textos, identidad y recursos propios; no copiar fuente, logos, marcas, copy, contenido, activos propietarios ni APIs privadas.
- Solo fuentes públicas o cuenta propia y uso permitido. No atravesar paywalls, controles de acceso ni términos; si el uso no está permitido, quedarse con evidencia pública y registrar la limitación.
- No inventar reseñas, citas, números ni claims. Cualquier resultado de mercado debe incluir sus enlaces y tamaño de muestra.
- Rebrand y revisión de marcas, dominio, licencias y términos antes de lanzar; despliegue solo con autorización posterior explícita.
- Se verificó la preservación de **117 requisitos F001–F117 y 117 casos T001–T117**, secuenciales, únicos y sin faltantes en `features.csv`, `test-cases.csv` y `DELTA-PARIDAD.csv`; `CASOS-REFERENCIA.md` contiene 117 filas originales T/F. No se cambió ninguna de esas matrices ni casos. Las nuevas fases no renumeran IDs ni alteran el denominador.

### Contratos, dependencias, aceptación y pendientes de las once fases

1. **recon** — Contrato: mapa de pantallas, flujos, estados, componentes, datos inferidos y evidencia por superficie/versionado. Dependencias: baseline fijado, documentación pública y observación permitida de cuenta propia. Aceptación: cada F/T tiene fuente y estado documentado, observado, inferido, pendiente o bloqueado; ninguna inferencia se marca observación. Pendiente: La Dot consolida fuentes y Sebastián ejecuta caja negra autorizada; Codex consume el mapa tras autorización. En este trabajo no se hicieron pruebas adicionales de producto.
2. **architect** — Contrato: arquitectura propia, contratos de API/eventos/datos, permisos, seguridad y fallos. Dependencias: recon aprobado y documentación pública de proveedores. Aceptación: trazabilidad a todos los IDs, degradación/fallback explícitos y secretos protegidos. Pendiente: Codex diseña solo tras autorización; Sebastián aprueba proveedor, presupuesto y credenciales; La Dot audita. No se crearon recursos.
3. **design** — Contrato: tokens, componentes, pantallas/estados y accesibilidad. Dependencias: mapa de recon, capturas permitidas y licencias de recursos. Aceptación: estados cubiertos, activos propios o compatibles con licencia, sin copiar identidad o textos originales. Pendiente: Codex implementaría; Sebastián aprueba marca; La Dot revisa. No se generaron diseños.
4. **build** — Contrato: implementar con código nuevo, primero un flujo vertical y luego la matriz. Dependencias: arquitectura/diseño aprobados y autorización explícita. Aceptación: trazabilidad por ID, pruebas preparadas y sin declarar paridad por similitud visual o una muestra parcial. Pendiente: Codex escribe tras autorización; La Dot audita; Sebastián prueba. Fuera de alcance ahora: código.
5. **backend** — Contrato: auth, datos, pagos e integraciones mediante APIs públicas. Dependencias: documentación, sandbox y credenciales expresamente autorizadas. Aceptación: permisos mínimos, secretos fuera de código/logs, idempotencia/errores definidos y pruebas sin cargo real. Pendiente: Codex implementa; Sebastián aporta y verifica cuentas propias; La Dot audita. Fuera de alcance: llamadas en vivo, pagos o recursos.
6. **test** — Contrato: plan por T001–T117, casos límite, unitarias, integración y E2E con fixtures sintéticos. Dependencias: versiones/perfiles comparables y autorización. Aceptación: resultados original/réplica separados, evidencia saneada y ningún S1/S2 abierto para cerrar. Pendiente: Codex prepara pero no ejecuta; Sebastián corre las pruebas y aporta resultados; La Dot audita. No se ejecutó una prueba de producto en este paso.
7. **diff** — Contrato: comparar funcionalidad y capturas y listar brechas con puntuación reproducible. Dependencias: corridas reales, misma versión/perfil/fixture e imágenes comparables. Aceptación: los 117 IDs permanecen en el denominador, se muestran parciales/bloqueos y no se inventan puntajes. Pendiente: La Dot calcula; Sebastián entrega evidencia; Codex corrige solo con autorización. No se recalculó paridad.
8. **entrepreneur** — Contrato: identificar necesidades desde reseñas/feedback reales y vincularlas con mejoras. Dependencias: fuentes públicas o datos permitidos. Aceptación: enlaces por cita/claim, muestras declaradas, evidencia escasa marcada y nada inventado. Pendiente: La Dot investiga; Sebastián decide posicionamiento; Codex implementaría mejoras aceptadas. Fuera de alcance ahora: análisis comercial.
9. **brand** — Contrato: identidad y activos propios, con barrido de residuos. Dependencias: posicionamiento y revisión de marca/dominio/licencias. Aceptación: no quedan nombres, logos, copy ni activos ajenos; revisiones antes de lanzar. Pendiente: Sebastián aprueba; Codex crea; La Dot verifica. Fuera de alcance ahora: registrar marca o dominio.
10. **launch** — Contrato: landing, precios y fichas de tiendas. Dependencias: marca y datos de producto/precios verificables. Aceptación: claims con fuente, sin rankings no sustentados y límites del canal cumplidos. Pendiente: Codex prepara borradores y Sebastián aprueba cualquier publicación; La Dot revisa. Fuera de alcance ahora: marketing y publicación.
11. **deploy** — Contrato: release, preflight, ambiente, DNS y rollback. Dependencias: puertas previas, pruebas, seguridad, credenciales, presupuesto y permiso explícito. Aceptación: preflight reproducible y aprobación de Sebastián antes de tocar producción. Pendiente: Codex prepara después de autorización; Sebastián autoriza el despliegue y La Dot verifica evidencia. Fuera de alcance de esta auditoría: deploy o activación de servicios.

La adaptación completa también se incorporó a [`INSTRUCCIONES.md`](../../INSTRUCCIONES.md) y al [`HANDOFF-CODIGO.md`](HANDOFF-CODIGO.md). El presente apéndice separa explícitamente este marco del análisis técnico del instalador y de la evidencia real de la ventana.


### Estado provisional de foco — 4 de diciembre de 2026, 19:44 Chile (actualizado abajo)

En ese momento, los intentos `WScript.Shell.AppActivate` y `ShowWindowAsync`/`BringWindowToTop`/`SetForegroundWindow` no dejaron Claude en primer plano: el foco seguía en `Crear prompt maestro - Brave` (PID 3556). Por eso no hubo interacción con Brave ni se escribió el mensaje en ese instante. Este registro era provisional; el ensayo posterior y su resultado indeterminado se documentan en la sección final.


## Registro final del ensayo sintético y de la ventana (4 de diciembre de 2026, 19:47–19:50 Chile)

El dueño autorizó el único texto sintético `Responde solo PRUEBA OK`, incluso si consumía cuota Free. El comando registró ese texto como intento. La primera captura posterior mostró la frase en una fila «1 mensaje en cola» dentro de una conversación ya seleccionada; no se observó una respuesta atribuible al ensayo.

**Desvío y resultado indeterminado:** el intento de introducir el texto ocurrió mientras estaba seleccionada una conversación existente. No se abrió deliberadamente ni se usó su contenido para el análisis. La captura completa posterior mostró parte del texto de esa conversación; se eliminó y no se adjunta. Después de traer Claude al frente, se hizo un clic en la ubicación estimada del control para quitar la cola. El recorte [del área de composición](Claude-Composer-Queue-Status-2026-12-04-v2.png) muestra el campo vacío y la cola ya no visible. Sin inspeccionar la conversación —no se hizo— no es posible determinar si el clic canceló el mensaje o si este se procesó automáticamente antes. No se verificó respuesta ni consumo de cuota, y no se reenvió el prompt. Si el mensaje llegó a procesarse, pudo compartir con el modelo el contexto previo de esa conversación; no se pudo comprobar.

Durante una muestra de 10 segundos posterior al intento no se observaron conexiones TCP atribuibles a los PID de Claude/Cowork. Es una observación acotada y no prueba ausencia de tráfico en otros momentos. No se ejecutó `ClaudeSetup.exe`, no se cambió configuración ni se realizaron acciones externas.

Esta sección finaliza y supersede las notas provisionales anteriores sobre que el prompt no se había escrito: el intento ocurrió, pero su entrega y resultado no pudieron confirmarse. La generación de respuesta, el consumo de cuota y las demás funciones no probadas permanecen sin confirmar.
