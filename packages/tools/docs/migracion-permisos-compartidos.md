# Guía de Migración: Uso de SharedPermissionManager en Herramientas

Esta guía explica cómo migrar las herramientas existentes para utilizar el SharedPermissionManager compartido en lugar de crear nuevas instancias de PermissionManager en cada llamada.

## 1. Inicialización del Sistema de Permisos Compartidos

Primero, asegúrate de inicializar el SharedPermissionManager al inicio de tu aplicación:

```typescript
import { SharedPermissionManager } from "../../core/src/SharedPermissionManager.ts";
import { DEFAULT_POLICY } from "../../core/src/policies/default-policy.ts";

// Inicializar con la política predeterminada
const sharedManager = SharedPermissionManager.getInstance();
sharedManager.initialize(DEFAULT_POLICY);

// O inicializar con una política personalizada
const customPolicyConfig = {
  // Configuración de política personalizada
};

sharedManager.initialize(customPolicyConfig);
```

## 2. Actualización de Herramientas Existentes

Para actualizar una herramienta existente, reemplaza la creación de nuevas instancias de PermissionManager con el uso del SharedPermissionManager.

### Antes (creación de nueva instancia en cada llamada):

```typescript
import { PermissionManager } from "../../core/src/PermissionManager.ts";

export function workspacePath(root: string, path: string, /* ... */) {
  // ... código de validación ...
  
  // Creación de nueva instancia en cada llamada (ineficiente)
  const permissionManager = new PermissionManager();
  const permissionRequest = {
    filePath: fullPath,
    permissionLevel,
    operation: 'path_validation'
  };
  
  // ... verificación de permisos ...
  
  return current;
}
```

### Después (uso del SharedPermissionManager):

```typescript
import { SharedPermissionManager } from "../../core/src/SharedPermissionManager.ts";

export function workspacePath(root: string, path: string, /* ... */) {
  // ... código de validación ...
  
  // Uso del PermissionManager compartido
  const sharedPermissionManager = SharedPermissionManager.getInstance().getPermissionManager();
  const permissionRequest = {
    filePath: fullPath,
    permissionLevel,
    operation: 'path_validation'
  };
  
  // ... verificación de permisos ...
  
  return current;
}
```

## 3. Actualización de Herramientas con Verificación de Permisos

Para herramientas que necesitan verificar permisos antes de ejecutar operaciones:

```typescript
import { SharedPermissionManager } from "../../core/src/SharedPermissionManager.ts";
import type { Tool, ToolCall } from "../../core/src/contracts.ts";

// Función auxiliar para verificar permisos
function checkToolPermission(tool: Tool, call: ToolCall): boolean {
  const sharedManager = SharedPermissionManager.getInstance();
  const permissionManager = sharedManager.getPermissionManager();
  
  const permission = permissionManager.checkPermission(tool, call);
  
  // Considerar "prompt" como permitido o requerir interacción del usuario
  return permission === "allow" || permission === "prompt";
}

// Ejemplo de herramienta actualizada
export const readFileTool: Tool = {
  name: "read_file",
  description: "Lee un archivo del sistema de archivos",
  effect: "read",
  args: {/* ... */},
  handler: async (ctx, args) => {
    // Verificar permisos antes de ejecutar
    const toolCall: ToolCall = {
      name: "read_file",
      args: { path: args.path }
    };
    
    if (!checkToolPermission(readFileTool, toolCall)) {
      throw new Error("Permiso denegado para leer el archivo");
    }
    
    // Lógica de lectura real
    return await readWorkspaceFile(ctx.workspace.root, args.path);
  }
};
```

## 4. Actualización de la Configuración de Políticas

Para actualizar la configuración de políticas en tiempo de ejecución:

```typescript
import { SharedPermissionManager } from "../../core/src/SharedPermissionManager.ts";

// Actualizar la configuración de políticas compartida
const sharedManager = SharedPermissionManager.getInstance();
sharedManager.updatePolicyConfig(newPolicyConfig);
```

## 5. Beneficios de la Migración

1. **Eficiencia**: Solo se crea una instancia de PermissionManager en lugar de múltiples instancias.
2. **Consistencia**: Todas las herramientas utilizan la misma configuración de permisos.
3. **Mantenimiento**: Cambios en la política se aplican a todas las herramientas automáticamente.
4. **Centralización**: Registro y gestión de permisos en un solo lugar.

## 6. Consideraciones Adicionales

- Asegúrate de que el SharedPermissionManager se inicialice antes de que cualquier herramienta intente usarlo.
- Las herramientas deben manejar correctamente los casos en los que los permisos sean "prompt" (requieren interacción del usuario).
- Considera implementar un mecanismo de fallback en caso de que el SharedPermissionManager no esté disponible.