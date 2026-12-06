# Documentación de Perfiles y Capacidades en SCode CLI

## Funcionalidades Implementadas

### 1. Declaración de Capacidades Explícitas
Los usuarios pueden declarar capacidades específicas para un perfil usando el comando:
```
scode profile declare <perfil-id> <capacidad1> <capacidad2> ...
```

Las capacidades disponibles son:
- `tools`: Soporte para herramientas estructuradas
- `streaming`: Soporte para transmisión de respuestas
- `parallelTools`: Soporte para llamadas paralelas a herramientas
- `image`: Soporte para entrada/salida de imágenes
- `audio`: Soporte para entrada/salida de audio
- `video`: Soporte para entrada/salida de video
- `document`: Soporte para entrada/salida de documentos

### 2. Manejo de Revisiones de Credenciales
Cuando se actualiza una credencial, se genera automáticamente una nueva revisión y se eliminan las capacidades previamente registradas para garantizar que se vuelvan a probar.

### 3. Persistencia de Cambios
Todos los cambios en los perfiles se guardan de forma segura en el archivo `profiles.json` con validación completa.

### 4. Catálogo de Modelos
El comando `scode profile catalog <perfil-id>` muestra todos los modelos disponibles para un perfil específico, soportando todos los protocolos:
- `openai-chat`
- `openai-responses`
- `nvidia-nim`
- `anthropic`
- `gemini`
- `ollama`

### 5. Prueba de Idas y Vueltas con Herramientas Estructuradas
El comando `scode profile probe <perfil-id>` realiza una prueba completa de ida y vuelta para verificar el soporte de herramientas:
1. Envía una solicitud para llamar a una herramienta específica
2. Verifica que el proveedor realice la llamada correctamente
3. Proporciona un resultado de prueba
4. Confirma que el proveedor procese correctamente el resultado de la herramienta

### 6. Detección de Capacidades
El sistema puede detectar correctamente capacidades soportadas, no soportadas o bloqueadas basándose en:
- Declaraciones explícitas del operador
- Pruebas automáticas realizadas por el sistema
- Errores de acceso o permisos
- Respuestas del proveedor

## Estados de Capacidades

- `declared`: Declarado explícitamente por el operador
- `observed`: Observado automáticamente mediante pruebas
- `unsupported`: No soportado por el proveedor
- `indeterminate`: Estado indeterminado debido a errores o respuesta incompleta
- `blocked`: Bloqueado por problemas de acceso o permisos

## Uso de Comandos

### Declarar capacidades:
```bash
scode profile declare mi-perfil tools image
```

### Ver catálogo de modelos:
```bash
scode profile catalog mi-perfil
```

### Probar capacidades:
```bash
scode profile probe mi-perfil
```

## Notas Técnicas

- Las capacidades se almacenan con una huella digital del perfil para garantizar que coincidan con la configuración actual
- Se valida que las credenciales estén correctamente configuradas antes de realizar pruebas
- Las pruebas de herramientas utilizan una herramienta de prueba especial llamada `scode_probe` para verificar el funcionamiento completo