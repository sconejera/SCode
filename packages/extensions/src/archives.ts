import { gunzipSync, inflateRawSync } from "node:zlib";

export interface ArchiveEntry {
  name: string;
  size: number;
  read(): Buffer;
}

const maxEntries = 2048;
const maxUnpacked = 32 * 1024 * 1024;

function validEntry(name: string): boolean {
  return Boolean(name) && !/[\\:\x00-\x1F]/.test(name) && !name.startsWith("/") && !name.split("/").some((part) => part === ".." || part === ".");
}

export function zipEntries(bytes: Buffer): ArchiveEntry[] {
  const ending = 0x06054b50;
  let offset = bytes.length - 22;
  while (offset >= Math.max(0, bytes.length - 65557)) {
    if (bytes.readUInt32LE(offset) === ending && offset + 22 + bytes.readUInt16LE(offset + 20) === bytes.length) break;
    offset--;
  }
  if (offset < Math.max(0, bytes.length - 65557) || bytes.readUInt16LE(offset + 4) || bytes.readUInt16LE(offset + 6)) {
    throw new Error("ZIP inválido o distribuido en varios volúmenes.");
  }
  const count = bytes.readUInt16LE(offset + 10);
  const central = bytes.readUInt32LE(offset + 16);
  const limit = central + bytes.readUInt32LE(offset + 12);
  if (count > maxEntries || bytes.readUInt16LE(offset + 8) !== count || limit !== offset) throw new Error("Índice ZIP inválido o por encima de los límites.");
  let position = central;
  let total = 0;
  const entries: ArchiveEntry[] = [];
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (position + 46 > limit || bytes.readUInt32LE(position) !== 0x02014b50) throw new Error("Registro ZIP inválido.");
    const flags = bytes.readUInt16LE(position + 8);
    const method = bytes.readUInt16LE(position + 10);
    const hash = bytes.readUInt32LE(position + 16);
    const compressed = bytes.readUInt32LE(position + 20);
    const size = bytes.readUInt32LE(position + 24);
    const length = bytes.readUInt16LE(position + 28);
    const local = bytes.readUInt32LE(position + 42);
    const ending = position + 46 + length + bytes.readUInt16LE(position + 30) + bytes.readUInt16LE(position + 32);
    if (ending > limit || !length || local + 30 > central || (flags & 1) !== 0 || (method !== 0 && method !== 8)
      || (total += size) > maxUnpacked || (bytes.readUInt32LE(position + 38) >>> 28) === 10) {
      throw new Error("ZIP cifrado, enlace, método incompatible o límite de extracción excedido.");
    }
    const encodedName = bytes.subarray(position + 46, position + 46 + length);
    const name = new TextDecoder("utf-8", { fatal: true }).decode(encodedName);
    if (!validEntry(name) || names.has(name) || bytes.readUInt32LE(local) !== 0x04034b50 || bytes.readUInt16LE(local + 8) !== method) {
      throw new Error("Ruta o encabezado ZIP no seguro.");
    }
    names.add(name);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    if (!encodedName.equals(bytes.subarray(local + 30, local + 30 + bytes.readUInt16LE(local + 26))) || start + compressed > central) {
      throw new Error("Tamaños ZIP incoherentes.");
    }
    if (!name.endsWith("/")) entries.push({ name, size, read() {
      const raw = bytes.subarray(start, start + compressed);
      const content = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: Math.max(1, size) });
      if (content.length !== size || Bun.hash.crc32(content) !== hash) throw new Error("El contenido ZIP no coincide con su índice.");
      return content;
    } });
    position = ending;
  }
  if (position !== limit) throw new Error("No coincide el número de entradas ZIP.");
  return entries;
}

export function tarEntries(bytes: Buffer, gzip: boolean): ArchiveEntry[] {
  const data = gzip ? gunzipSync(bytes, { maxOutputLength: maxUnpacked }) : bytes;
  const entries: ArchiveEntry[] = [];
  const names = new Set<string>();
  const headerText = (position: number, bytes: number) => data.subarray(position, position + bytes).toString("utf8").split("\0")[0]!.trim();
  let offset = 0;
  for (let count = 0; offset + 512 <= data.length; count++) {
    const header = data.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) {
      if (!data.subarray(offset).every((byte) => byte === 0)) throw new Error("Datos inesperados tras el final de TAR.");
      return entries;
    }
    if (count >= maxEntries) throw new Error("El TAR supera el número de entradas permitido.");
    const checksum = header.reduce((sum, value, index) => sum + (index >= 148 && index < 156 ? 32 : value), 0);
    const sizeField = headerText(offset + 124, 12);
    if (!/^[0-7]+$/.test(sizeField) || Number.parseInt(headerText(offset + 148, 8), 8) !== checksum) throw new Error("Tamaño o checksum TAR inválido.");
    const size = Number.parseInt(sizeField, 8);
    const prefix = headerText(offset + 345, 155);
    const name = (prefix ? prefix + "/" : "") + headerText(offset, 100);
    if (!validEntry(name) || names.has(name)) throw new Error("Ruta de archivo TAR no segura.");
    names.add(name);
    const type = data[offset + 156];
    const start = offset + 512;
    const end = start + size;
    if (!Number.isSafeInteger(size) || end > data.length) throw new Error("Contenido TAR incompleto.");
    if (type === 0 || type === 48) entries.push({ name, size, read: () => data.subarray(start, end) });
    else if (type !== 53) throw new Error("Entrada TAR ampliada, enlace o dispositivo no compatible.");
    offset = start + Math.ceil(size / 512) * 512;
  }
  throw new Error("TAR sin marcador final.");
}

function unescapeXml(value: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (raw, entity: string) => {
    if (entity[0] !== "#") return named[entity] ?? raw;
    const hex = entity[1]?.toLowerCase() === "x";
    const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : raw;
  });
}

export function officeText(entry: ArchiveEntry, sharedStrings?: string[]): string {
  const raw = entry.read().toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw new Error("XML con definiciones o entidades externas no autorizado.");
  if (sharedStrings) {
    return [...raw.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((row) => [...row[1]!.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map((cell) => {
      const header = cell[1]!;
      const data = cell[2]!;
      const value = unescapeXml(/<v\b[^>]*>([^<]*)<\/v>/.exec(data)?.[1] ?? "");
      const display = /\bt="s"/.test(header) ? sharedStrings[Number(value)] ?? "" : /\bt="inlineStr"/.test(header) ? officeRuns(data).join("") : value;
      return (/\br="([^"]*)"/.exec(header)?.[1] ?? "?") + ": " + display;
    }).join("\t")).join("\n");
  }
  return officeRuns(raw).join("\n");
}

function officeRuns(xml: string): string[] {
  return [...xml.matchAll(/<(?:w:|a:)?t\b[^>]*>([^<]*)<\/(?:w:|a:)?t>/g)].map((item) => unescapeXml(item[1]!));
}

export function spreadsheetStrings(entry?: ArchiveEntry): string[] {
  if (!entry) return [];
  const raw = entry.read().toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw new Error("XML con definiciones o entidades externas no autorizado.");
  return [...raw.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((part) => officeRuns(part[1]!).join(""));
}
