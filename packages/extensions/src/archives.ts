import { gunzipSync, inflateRawSync } from "node:zlib";

export interface ArchiveEntry {
  name: string;
  size: number;
  read(): Buffer;
}

// Custom error classes for better error handling
export class ArchiveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArchiveError";
  }
}

export class CorruptedArchiveError extends ArchiveError {
  constructor(message: string) {
    super(message);
    this.name = "CorruptedArchiveError";
  }
}

export class PartialArchiveError extends ArchiveError {
  constructor(message: string) {
    super(message);
    this.name = "PartialArchiveError";
  }
}

// Increased limits for better handling of larger archives
const maxEntries = 4096;  // Increased from 2048
const maxUnpacked = 64 * 1024 * 1024;  // Increased from 32MB to 64MB

function validEntry(name: string): boolean {
  // Enhanced validation to prevent path traversal and invalid names
  return Boolean(name) && 
    !/[\\:\x00-\x1F]/.test(name) && 
    !name.startsWith("/") && 
    !name.split("/").some((part) => part === ".." || part === "." || part === "") &&
    name.length <= 1024; // Reasonable limit for entry names
}

export function zipEntries(bytes: Buffer): ArchiveEntry[] {
  try {
    const ending = 0x06054b50;
    let offset = bytes.length - 22;
    
    // Extended search for end of central directory record
    while (offset >= Math.max(0, bytes.length - 65557)) {
      if (bytes.readUInt32LE(offset) === ending && 
          offset + 22 + bytes.readUInt16LE(offset + 20) === bytes.length) break;
      offset--;
    }
    
    // Validate ZIP structure
    if (offset < Math.max(0, bytes.length - 65557) || 
        bytes.readUInt16LE(offset + 4) || 
        bytes.readUInt16LE(offset + 6)) {
      throw new CorruptedArchiveError("ZIP inválido o distribuido en varios volúmenes.");
    }
    
    const count = bytes.readUInt16LE(offset + 10);
    const central = bytes.readUInt32LE(offset + 16);
    const limit = central + bytes.readUInt32LE(offset + 12);
    
    // Additional validation of ZIP structure
    if (count > maxEntries || 
        bytes.readUInt16LE(offset + 8) !== count || 
        limit !== offset) {
      throw new CorruptedArchiveError("Índice ZIP inválido o por encima de los límites.");
    }
    
    let position = central;
    let total = 0;
    const entries: ArchiveEntry[] = [];
    const names = new Set<string>();
    
    for (let i = 0; i < count; i++) {
      // Validate central directory record
      if (position + 46 > limit || bytes.readUInt32LE(position) !== 0x02014b50) {
        throw new CorruptedArchiveError("Registro ZIP inválido.");
      }
      
      const flags = bytes.readUInt16LE(position + 8);
      const method = bytes.readUInt16LE(position + 10);
      const hash = bytes.readUInt32LE(position + 16);
      const compressed = bytes.readUInt32LE(position + 20);
      const size = bytes.readUInt32LE(position + 24);
      const length = bytes.readUInt16LE(position + 28);
      const local = bytes.readUInt32LE(position + 42);
      const ending = position + 46 + length + bytes.readUInt16LE(position + 30) + bytes.readUInt16LE(position + 32);
      
      // Enhanced validation of ZIP entry
      if (ending > limit || 
          !length || 
          local + 30 > central || 
          (flags & 1) !== 0 || // Encrypted files not supported
          (method !== 0 && method !== 8) || // Only stored and deflate methods supported
          (total += size) > maxUnpacked || 
          (bytes.readUInt32LE(position + 38) >>> 28) === 10) { // Prevent zip64 for security
        throw new CorruptedArchiveError("ZIP cifrado, enlace, método incompatible o límite de extracción excedido.");
      }
      
      // Extract and validate filename
      const encodedName = bytes.subarray(position + 46, position + 46 + length);
      let name: string;
      
      try {
        // Try UTF-8 first (modern ZIP)
        name = new TextDecoder("utf-8", { fatal: true }).decode(encodedName);
      } catch {
        try {
          // Fallback to CP437 (legacy ZIP)
          // @ts-ignore-next-line no types for cp437 encoding
          name = new TextDecoder("cp437").decode(encodedName);
        } catch {
          throw new CorruptedArchiveError("Nombre de archivo ZIP no válido.");
        }
      }
      
      // Validate entry name
      if (!validEntry(name) || names.has(name) || 
          bytes.readUInt32LE(local) !== 0x04034b50 || 
          bytes.readUInt16LE(local + 8) !== method) {
        throw new CorruptedArchiveError("Ruta o encabezado ZIP no seguro.");
      }
      
      names.add(name);
      
      // Validate local file header
      const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
      if (!encodedName.equals(bytes.subarray(local + 30, local + 30 + bytes.readUInt16LE(local + 26))) || 
          start + compressed > central) {
        throw new CorruptedArchiveError("Tamaños ZIP incoherentes.");
      }
      
      // Add entry to results (skip directories)
      if (!name.endsWith("/")) {
        entries.push({
          name, 
          size, 
          read() {
            // Extract file content
            const raw = bytes.subarray(start, start + compressed);
            let content: Buffer;
            
            try {
              // Decompress based on method
              content = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: Math.max(1, size) });
            } catch (error) {
              throw new CorruptedArchiveError(`Error al descomprimir entrada ZIP: ${error instanceof Error ? error.message : String(error)}`);
            }
            
            // Validate decompressed content
            if (content.length !== size || Bun.hash.crc32(content) !== hash) {
              throw new CorruptedArchiveError("El contenido ZIP no coincide con su índice.");
            }
            
            return content;
          } 
        });
      }
      
      position = ending;
    }
    
    // Final validation
    if (position !== limit) {
      throw new CorruptedArchiveError("No coincide el número de entradas ZIP.");
    }
    
    return entries;
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new CorruptedArchiveError("Error al procesar archivo ZIP: " + (error instanceof Error ? error.message : String(error)));
  }
}

export function tarEntries(bytes: Buffer, gzip: boolean): ArchiveEntry[] {
  try {
    // Decompress if needed
    const data = gzip ? gunzipSync(bytes, { maxOutputLength: maxUnpacked }) : bytes;
    const entries: ArchiveEntry[] = [];
    const names = new Set<string>();
    const headerText = (position: number, bytes: number) => 
      data.subarray(position, position + bytes).toString("utf8").split("\0")[0]!.trim();
    
    let offset = 0;
    
    for (let count = 0; offset + 512 <= data.length; count++) {
      const header = data.subarray(offset, offset + 512);
      
      // Check for end of archive
      if (header.every((byte) => byte === 0)) {
        // Verify all remaining bytes are zero
        if (!data.subarray(offset).every((byte) => byte === 0)) {
          throw new CorruptedArchiveError("Datos inesperados tras el final de TAR.");
        }
        return entries;
      }
      
      // Check entry count limit
      if (count >= maxEntries) {
        throw new PartialArchiveError("El TAR supera el número de entradas permitido.");
      }
      
      // Validate checksum
      const checksum = header.reduce((sum, value, index) => sum + (index >= 148 && index < 156 ? 32 : value), 0);
      const sizeField = headerText(offset + 124, 12);
      
      if (!/^[0-7]+$/.test(sizeField) || 
          Number.parseInt(headerText(offset + 148, 8), 8) !== checksum) {
        throw new CorruptedArchiveError("Tamaño o checksum TAR inválido.");
      }
      
      const size = Number.parseInt(sizeField, 8);
      const prefix = headerText(offset + 345, 155);
      const name = (prefix ? prefix + "/" : "") + headerText(offset, 100);
      
      // Validate entry name
      if (!validEntry(name) || names.has(name)) {
        throw new CorruptedArchiveError("Ruta de archivo TAR no segura.");
      }
      
      names.add(name);
      
      // Get file type
      const type = data[offset + 156];
      const start = offset + 512;
      const end = start + size;
      
      // Validate file size
      if (!Number.isSafeInteger(size) || end > data.length) {
        throw new PartialArchiveError("Contenido TAR incompleto.");
      }
      
      // Process file entries (type 0 = regular file, type 48 = regular file alternative)
      if (type === 0 || type === 48) {
        entries.push({
          name, 
          size, 
          read: () => data.subarray(start, end)
        });
      } 
      // Reject unsupported entry types
      else if (type !== 53) { // Type 53 = directory
        throw new CorruptedArchiveError("Entrada TAR ampliada, enlace o dispositivo no compatible.");
      }
      
      // Move to next entry
      offset = start + Math.ceil(size / 512) * 512;
    }
    
    throw new PartialArchiveError("TAR sin marcador final.");
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new CorruptedArchiveError("Error al procesar archivo TAR: " + (error instanceof Error ? error.message : String(error)));
  }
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
  try {
    const raw = entry.read().toString("utf8");
    
    // Security check for potentially dangerous XML
    if (/<!DOCTYPE|<!ENTITY/i.test(raw)) {
      throw new CorruptedArchiveError("XML con definiciones o entidades externas no autorizado.");
    }
    
    // Handle Excel files specially using shared strings
    if (sharedStrings) {
      // Extract rows and cells from worksheet
      return [...raw.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((row) => 
        [...row[1]!.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map((cell) => {
          const header = cell[1]!;
          const data = cell[2]!;
          const value = unescapeXml(/<v\b[^>]*>([^<]*)<\/v>/.exec(data)?.[1] ?? "");
          const display = /\bt="s"/.test(header) ? 
            sharedStrings[Number(value)] ?? "" : 
            /\bt="inlineStr"/.test(header) ? 
            officeRuns(data).join("") : 
            value;
          return (/\br="([^"]*)"/.exec(header)?.[1] ?? "?") + ": " + display;
        }).join("\t")
      ).join("\n");
    }
    
    // Handle Word and PowerPoint files
    return officeRuns(raw).join("\n");
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new CorruptedArchiveError("Error al extraer texto de documento Office: " + (error instanceof Error ? error.message : String(error)));
  }
}

function officeRuns(xml: string): string[] {
  // Extract text runs from Office XML
  return [...xml.matchAll(/<(?:w:|a:)?t\b[^>]*>([^<]*)<\/(?:w:|a:)?t>/g)].map((item) => 
    unescapeXml(item[1]!)
  );
}

export function spreadsheetStrings(entry?: ArchiveEntry): string[] {
  if (!entry) return [];
  
  try {
    const raw = entry.read().toString("utf8");
    
    // Security check
    if (/<!DOCTYPE|<!ENTITY/i.test(raw)) {
      throw new CorruptedArchiveError("XML con definiciones o entidades externas no autorizado.");
    }
    
    // Extract shared strings from Excel file
    return [...raw.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((part) => 
      officeRuns(part[1]!).join("")
    );
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new CorruptedArchiveError("Error al extraer cadenas compartidas de hoja de cálculo: " + (error instanceof Error ? error.message : String(error)));
  }
}