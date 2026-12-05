import os from "os";
import { join } from "path";

/**
 * Obtiene el directorio de datos de la aplicación
 * @returns Ruta al directorio de datos
 */
export function dataDirectory(): string {
  // Determinar el directorio base según el sistema operativo
  let baseDir: string;
  
  switch (os.platform()) {
    case "win32":
      // En Windows, usar LOCALAPPDATA o USERPROFILE
      baseDir = process.env.LOCALAPPDATA || process.env.USERPROFILE || os.homedir();
      return join(baseDir, "SCode");
      
    case "darwin":
      // En macOS, usar ~/Library/Application Support
      return join(os.homedir(), "Library", "Application Support", "SCode");
      
    case "linux":
      // En Linux, usar XDG_DATA_HOME o ~/.local/share
      const xdgDataHome = process.env.XDG_DATA_HOME;
      if (xdgDataHome) {
        return join(xdgDataHome, "scode");
      }
      return join(os.homedir(), ".local", "share", "scode");
      
    default:
      // Por defecto, usar el home directory
      return join(os.homedir(), ".scode");
  }
}