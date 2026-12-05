import { constants, closeSync, fstatSync, lstatSync, openSync, readSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

export function within(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

export function canonicalFile(root: string, path: string): string {
  const base = realpathSync(root);
  const target = realpathSync(resolve(base, path));
  if (!within(base, target)) throw new Error("La ruta queda fuera del ámbito autorizado.");
  return target;
}

export function sensitivePath(path: string): boolean {
  return /(?:^|[/\\])(?:\.git|\.ssh|\.aws|\.env(?:\.[^/\\]+)?|\.npmrc|\.netrc|credentials(?:\.[^/\\]+)?|id_(?:rsa|ed25519)|[^/\\]+\.(?:pem|p12|pfx|key))(?:[/\\]|$)/i.test(path);
}

export function readBounded(path: string, maximum: number, prefix = maximum): Buffer {
  const before = lstatSync(path);
  if (!before.isFile() || before.size > maximum) throw new Error("Archivo irregular o por encima del tamaño permitido.");
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino || opened.size > maximum) {
      throw new Error("El archivo cambió al abrirlo o excede el tamaño permitido.");
    }
    const bytes = Buffer.allocUnsafe(Math.min(opened.size, prefix));
    for (let pos = 0; pos < bytes.length;) {
      const count = readSync(fd, bytes, pos, bytes.length - pos, null);
      if (!count) throw new Error("Lectura incompleta: el archivo cambió.");
      pos += count;
    }
    const after = fstatSync(fd);
    if (after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs) {
      throw new Error("El archivo cambió durante la lectura.");
    }
    return bytes;
  } finally {
    closeSync(fd);
  }
}
