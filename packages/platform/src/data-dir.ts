import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

export function dataDirectory(override?: string): string {
  if (override !== undefined) {
    if (!override.trim()) throw new Error("El directorio de datos está vacío.");
    return resolve(override);
  }

  const home = homedir();
  if (!home || !isAbsolute(home)) throw new Error("No se pudo resolver el directorio del usuario.");

  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA;
    return join(local && isAbsolute(local) ? local : join(home, "AppData", "Local"), "SCode");
  }
  if (process.platform === "darwin") return join(home, "Library", "Application Support", "SCode");

  const xdg = process.env.XDG_DATA_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(home, ".local", "share"), "scode");
}
