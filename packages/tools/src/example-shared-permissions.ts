/**
 * Ejemplo de integración de SharedPermissionManager en herramientas existentes
 * Este archivo muestra cómo las herramientas pueden utilizar el PermissionManager compartido
 */

import { SharedPermissionManager } from "../../core/src/SharedPermissionManager.ts";
import type { Tool, ToolCall } from "../../core/src/contracts.ts";
import type { PolicyConfig } from "../../core/src/permissions/types/index/index.ts";

/**
 * Ejemplo de inicialización del SharedPermissionManager
 * Esta función debería llamarse una vez al iniciar la aplicación
 */
export function initializeSharedPermissionManager(customPolicyConfig?: PolicyConfig): void {
  const sharedManager = SharedPermissionManager.getInstance();
  sharedManager.initialize(customPolicyConfig);
  
  console.log("Shared PermissionManager initialized");
}

/**
 * Ejemplo de cómo una herramienta puede verificar permisos usando el manager compartido
 * @param tool La herramienta que se va a ejecutar
 * @param call Los detalles de la llamada a la herramienta
 * @returns true si se permite la operación, false en caso contrario
 */
export function checkToolPermission(tool: Tool, call: ToolCall): boolean {
  const sharedManager = SharedPermissionManager.getInstance();
  const permissionManager = sharedManager.getPermissionManager();
  
  const permission = permissionManager.checkPermission(tool, call);
  
  // Para fines de demostración, consideramos "prompt" como permitido
  // En una implementación real, esto podría requerir interacción del usuario
  return permission === "allow" || permission === "prompt";
}

/**
 * Ejemplo de cómo actualizar la configuración de políticas
 * @param newPolicyConfig La nueva configuración de políticas
 */
export function updatePolicyConfiguration(newPolicyConfig: PolicyConfig): void {
  const sharedManager = SharedPermissionManager.getInstance();
  sharedManager.updatePolicyConfig(newPolicyConfig);
  
  console.log("Policy configuration updated");
}

/**
 * Ejemplo de herramienta filesystem que utiliza el PermissionManager compartido
 */
export const exampleFilesystemTool: Tool = {
  name: "example_read_file",
  description: "Lee un archivo del sistema de archivos con verificación de permisos",
  effect: "read",
  args: {
    type: "object",
    properties: {
      path: { type: "string", description: "Ruta del archivo a leer" }
    },
    required: ["path"]
  },
  handler: async (ctx, args) => {
    // Verificar permisos antes de ejecutar la operación
    const toolCall: ToolCall = {
      name: "example_read_file",
      args: { path: args.path }
    };
    
    if (!checkToolPermission(exampleFilesystemTool, toolCall)) {
      throw new Error("Permiso denegado para leer el archivo");
    }
    
    // Aquí iría la lógica real de lectura de archivos
    // Por ahora solo simulamos la operación
    console.log(`Leyendo archivo: ${args.path}`);
    return { content: "Contenido del archivo de ejemplo" };
  }
};

/**
 * Ejemplo de herramienta terminal que utiliza el PermissionManager compartido
 */
export const exampleTerminalTool: Tool = {
  name: "example_terminal_command",
  description: "Ejecuta un comando en la terminal con verificación de permisos",
  effect: "execute",
  args: {
    type: "object",
    properties: {
      command: { type: "string", description: "Comando a ejecutar" }
    },
    required: ["command"]
  },
  handler: async (ctx, args) => {
    // Verificar permisos antes de ejecutar la operación
    const toolCall: ToolCall = {
      name: "example_terminal_command",
      args: { command: args.command }
    };
    
    if (!checkToolPermission(exampleTerminalTool, toolCall)) {
      throw new Error("Permiso denegado para ejecutar comando en terminal");
    }
    
    // Aquí iría la lógica real de ejecución de comandos
    // Por ahora solo simulamos la operación
    console.log(`Ejecutando comando: ${args.command}`);
    return { output: "Salida del comando de ejemplo" };
  }
};