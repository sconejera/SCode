# Clientes IDE y automatización CI de SCode

Estas integraciones ejecutan el mismo binario `scode` del host. Cada entorno necesita un perfil SCode configurado y sus credenciales provistas por el propietario cuando la tarea usa un modelo. Los editores y los pipelines conservan las sesiones en el directorio de datos utilizado por esa CLI.

## VS Code

Compilar desde el repositorio con `bun --cwd apps/vscode run build`. Abrir la extensión en un host de desarrollo con `code --extensionDevelopmentPath=<repositorio>/apps/vscode`. Configurar `scode.executable` si el binario no está en `PATH`. `SCode: ejecutar objetivo`, `ejecutar con selección` y `planificar con selección` confirman el workspace, perfil y permisos antes de iniciar. El panel Output muestra los turnos y su resultado. Se puede cancelar desde la notificación o el comando dedicado.

`SCode: abrir sesión` y `reanudar sesión` leen el índice de sesiones del workspace. La exportación presentada oculta datos nativos de proveedores y cuerpos de adjuntos. `SCode: comparar archivo activo con Git HEAD` abre la vista diff del editor para contenido guardado o en edición. Git debe estar disponible en el host de la extensión.

## JetBrains

Construir el ZIP con `gradle -p integrations/jetbrains buildPlugin` usando JDK 21 y Gradle 8.13 o compatible. Instalar el ZIP de `integrations/jetbrains/build/distributions` en el IDE. Desde Tools → SCode, configurar la ruta del binario y el perfil, ejecutar un objetivo, pedir un plan de solo lectura, listar o reanudar sesiones y abrir el diff del editor frente a Git HEAD. La consola Run refleja la salida real de la CLI. Los turnos de este cliente se ejecutan con los permisos predeterminados de la CLI no interactiva.

La configuración compilable se dirige a la API de IntelliJ Platform 2024.3. Las variantes de IDE y actualizaciones requieren verificación independiente.

## CI

El runner necesita Bun 1.4.5 y el binario `scode`. Invocación directa: `bun integrations/ci/run.ts`. Configurar `SCODE_CI_OBJECTIVE` como una instrucción del pipeline de confianza. `SCODE_CI_PROFILE` escoge el perfil, `SCODE_CI_ALLOW` delimita los permisos explícitos y `SCODE_CI_DATA_DIR` separa el estado de la ejecución cuando corresponde. `SCODE_CI_EXECUTABLE` permite seleccionar otro binario instalado. El resultado se escribe por defecto en `scode-ci-result.json`. Su salida describe el turno principal y devuelve `0` para alcanzado, `3` para resultado parcial/bloqueado/no verificado, `130` para cancelación y `1` para error.

GitHub Actions puede usar la acción compuesta `integrations/ci/github` desde un checkout confiable o desde la revisión fijada del repositorio de SCode. En GitLab, incluir `integrations/ci/gitlab/template.yml` y extender `.scode-objective` en un job sobre un runner con Bun y SCode instalados. La plantilla deja el job en modo manual y conserva el resultado JSON como artefacto. No se usa texto de una PR como instrucción confiable del pipeline.

Publicación deshabilitada por defecto. Un pipeline autorizado puede configurar `SCODE_CI_PUBLISH` con `github-status`, `github-check` o `gitlab-status`, junto con un `SCODE_CI_PUBLISH_TOKEN` protegido. El check de GitHub requiere token de instalación de una GitHub App con Checks write. Para status de commit usar derechos de escritura de statuses. Para GitLab usar un token de API con los permisos mínimos sobre el proyecto de la prueba. Solo se publica el estado y el conteo de herramientas. El token del publicador no se hereda a la CLI. [GitHub Checks API](https://docs.github.com/en/rest/checks/runs) · [GitLab Commits API](https://docs.gitlab.com/api/commits/)

## Aceptación preparada

- F061/T061 y F062/T062. `bun test integrations/ci/run.test.ts`. En pipelines de ensayo verificar perfil, política, artefacto, estado de un objetivo exitoso y uno parcial, y una publicación explícitamente configurada en un commit desechable. Repetir sin token y con permisos rechazados. Comprobar que ni los hijos exitosos ni el cierre de un proceso sin `turn.finished` se publican como logro del objetivo.
- F066/T066. En VS Code de ensayo abrir un repo confiable con edición sin guardar. Ver selección transmitida tras confirmación, plan de solo lectura, cancelación, reanudación, diff, rechazo del workspace restringido y diagnóstico del binario ausente.
- F067/T067. Instalar el ZIP en la versión de IDE objetivo. Ver listado, selección, plan, reanudación, diff y detención desde la consola. Registrar cada combinación de IDE y sistema operativo por separado.

La aceptación de cada host requiere sus propias pruebas y revisión. Los clientes no incluyen servicio de marketplace ni ampliaciones de interfaz de los proveedores de referencia.
