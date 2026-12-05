# Actualización de PolicyEngine y PermissionManager para H3

## Cambios realizados

Se han actualizado los componentes `PolicyEngine` y `PermissionManager` para trabajar correctamente con la nueva configuración de políticas H3:

### PolicyEngine

1. **Refactorización completa**: Se ha reimplementado el `PolicyEngine` para usar la nueva estructura de configuración de políticas H3.
2. **Verificación de permisos mejorada**: Ahora verifica permisos basándose en las categorías de herramientas definidas en la configuración:
   - TerminalTools
   - GitTools
   - WebSearchTools
   - FilesystemTools
   - BrowserTools
3. **Reglas de seguridad**: Implementa verificación de reglas de seguridad avanzadas:
   - Comandos restringidos
   - Restricciones de sistema de archivos
   - Control de acceso a red
4. **Compatibilidad hacia atrás**: Mantiene la misma interfaz pública para compatibilidad con código existente.

### PermissionManager

1. **Integración con PolicyEngine**: Ahora utiliza el `PolicyEngine` actualizado para la verificación de permisos.
2. **Alias de tipos**: Se ha añadido un alias de tipo `Permission` para mantener compatibilidad con la API existente.
3. **Métodos actualizados**: Todos los métodos han sido verificados para asegurar que funcionan correctamente con la nueva configuración.

## Características clave

### Categorías de herramientas
- Cada tipo de herramienta tiene su propia configuración de permisos
- Las políticas se aplican basándose en el `effect` de la herramienta y su nombre

### Reglas de seguridad
- Comandos restringidos: Lista de comandos que siempre serán denegados
- Restricciones de sistema de archivos: Control de acceso a rutas específicas
- Control de red: Restricción de conexiones salientes con excepciones para localhost

### Compatibilidad
- La API existente no ha cambiado, manteniendo compatibilidad hacia atrás
- Los tipos han sido actualizados para reflejar la nueva estructura
- Los métodos estáticos siguen funcionando como se esperaba

## Uso

```typescript
// Crear con política por defecto
const pm = new PermissionManager();

// Crear con política personalizada
const customConfig = { ...DEFAULT_POLICY, defaultPermission: 'deny' };
const pm = new PermissionManager(customConfig);

// Verificar permisos
const permission = pm.checkPermission(tool, call);

// Actualizar configuración
pm.updatePolicyConfig({ filesystemTools: { read_file: 'deny' } });
```