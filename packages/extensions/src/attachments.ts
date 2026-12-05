import { realpathSync } from "node:fs";
import { basename, extname, relative, resolve } from "node:path";
import { officeText, spreadsheetStrings, tarEntries, zipEntries, type ArchiveEntry } from "./archives.ts";
import { canonicalFile, readBounded, sensitivePath } from "./scope.ts";

export type AttachmentKind = "text" | "code" | "spreadsheet" | "document" | "archive" | "image" | "audio" | "video" | "binary";
export interface AttachmentReference {
  source: string;
  coverage: "full" | "partial" | "metadata";
  page?: number;
  startSeconds?: number;
  endSeconds?: number;
}
export interface Attachment {
  name: string;
  sha256: string;
  mime: string;
  kind: AttachmentKind;
  size: number;
  bytes: Uint8Array;
  text?: string;
  references: AttachmentReference[];
  limitations: string[];
}
interface LoadOptions {
  root: string;
  allowOutsideWorkspace?: boolean;
  maxBytes?: number;
  maxText?: number;
}
export interface AttachmentProfile {
  id: string;
  modalities: readonly string[];
  remote?: boolean;
  mimeTypes?: readonly string[];
  maxAttachmentBytes?: number;
}

type Classified = Pick<Attachment, "mime" | "kind"> & { text?: string; archive?: ArchiveEntry[]; office?: "docx" | "pptx" | "xlsx" };
// Updated limits for better handling of different file types
const hardBytes = 128 * 1024 * 1024; // Increased from 64MB to 128MB
const code = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".rs", ".go", ".java", ".kt", ".c", ".cc", ".cpp", ".h", ".hpp", ".cs", ".rb", ".php", ".swift", ".sql", ".html", ".css", ".sh", ".ps1", ".toml", ".yaml", ".yml", ".xml", ".md", ".markdown"]);

function textFrom(bytes: Buffer): string | undefined {
  try {
    // Handle UTF-16 with BOM
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le", { fatal: true }).decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be", { fatal: true }).decode(bytes);
    
    // Try UTF-8 first
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    
    // Check for binary characters
    if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text)) {
      // Allow common whitespace and control characters in text files but reject binary
      return undefined;
    }
    
    return text;
  } catch {
    return undefined;
  }
}

function classify(file: string, bytes: Buffer): Classified {
  const at = (offset: number, value: string) => bytes.subarray(offset, offset + value.length).toString("latin1") === value;
  
  // PDF detection
  if (at(0, "%PDF-")) return { kind: "document", mime: "application/pdf" };
  
  // Image formats
  if (at(0, "\x89PNG\x0D\x0A\x1A\x0A")) return { kind: "image", mime: "image/png" };
  if (at(0, "\xFF\xD8\xFF")) return { kind: "image", mime: "image/jpeg" };
  if (at(0, "GIF87a") || at(0, "GIF89a")) return { kind: "image", mime: "image/gif" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { kind: "image", mime: "image/webp" };
  if (at(0, "BM") && bytes.length >= 54) return { kind: "image", mime: "image/bmp" };
  
  // Audio formats
  if (at(0, "RIFF") && at(8, "WAVE")) return { kind: "audio", mime: "audio/wav" };
  if (at(0, "fLaC")) return { kind: "audio", mime: "audio/flac" };
  if (at(0, "ID3") || (bytes.length >= 4 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0 && (bytes[2]! & 0xf0) !== 0xf0)) return { kind: "audio", mime: "audio/mpeg" };
  if (at(0, "OggS")) return { kind: "audio", mime: "audio/ogg" };
  
  // More container-based detection
  if (at(4, "ftyp")) {
    const brand = bytes.subarray(8, 12).toString("latin1");
    if (["M4A ", "M4B ", "F4A ", "F4B "].includes(brand)) return { kind: "audio", mime: "audio/mp4" };
    if (["qt  ", "moov"].includes(brand)) return { kind: "video", mime: "video/quicktime" };
    return { kind: "video", mime: "video/mp4" };
  }
  
  // Matroska/WebM
  if (at(0, "\x1A\x45\xDF\xA3")) {
    const slice = bytes.subarray(0, Math.min(4096, bytes.length));
    return { 
      kind: "video", 
      mime: slice.includes(Buffer.from("webm")) ? "video/webm" : "video/x-matroska" 
    };
  }
  
  // AVI files
  if (at(0, "RIFF") && at(8, "AVI ")) return { kind: "video", mime: "video/x-msvideo" };
  
  // Archive formats
  if (at(0, "PK\x03\x04") || at(0, "PK\x05\x06") || at(0, "PK\x07\x08")) {
    const archive = zipEntries(bytes);
    const names = new Set(archive.map(({ name }) => name));
    
    // Office documents
    if (names.has("[Content_Types].xml")) {
      if (names.has("word/document.xml")) {
        return { kind: "document", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", archive, office: "docx" };
      }
      if (names.has("ppt/presentation.xml")) {
        return { kind: "document", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", archive, office: "pptx" };
      }
      if (names.has("xl/workbook.xml")) {
        return { kind: "spreadsheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", archive, office: "xlsx" };
      }
    }
    
    // Other ZIP archives
    return { kind: "archive", mime: "application/zip", archive };
  }
  
  // TAR formats
  if (at(257, "ustar\x20\x20\x00")) return { kind: "archive", mime: "application/x-tar", archive: tarEntries(bytes, false) };
  if (at(257, "ustar\x00")) return { kind: "archive", mime: "application/x-tar", archive: tarEntries(bytes, false) };
  if (at(0, "\x1F\x8B")) return { kind: "archive", mime: "application/gzip", archive: tarEntries(bytes, true) };
  
  // Plain text and code files
  const text = textFrom(bytes);
  if (text !== undefined) {
    // SVG images
    if (/^\s*(?:<\?xml[^>]*\?>\s*)?<svg(?:\s|>)/i.test(text)) {
      return { kind: "image", mime: "image/svg+xml", text };
    }
    
    // JSON files
    if (extname(file).toLowerCase() === ".json") {
      try { 
        JSON.parse(text); 
        return { kind: "text", mime: "application/json", text }; 
      } catch { 
        /* Preserve unparseable source as plain text. */ 
      }
    }
    
    // Spreadsheet formats
    const extension = extname(file).toLowerCase();
    if ([".csv", ".tsv"].includes(extension) && (text.includes(extension === ".csv" ? "," : "\t") || !text.trim())) {
      return { kind: "spreadsheet", mime: extension === ".csv" ? "text/csv" : "text/tab-separated-values", text };
    }
    
    // Code and text files
    return { kind: code.has(extension) ? "code" : "text", mime: "text/plain", text };
  }
  
  // Binary fallback
  return { kind: "binary", mime: "application/octet-stream" };
}

export function loadAttachment(file: string, options: LoadOptions): Attachment {
  // Default limits based on file type
  const defaultMaxBytes = options.maxBytes ?? (
    options.maxText ? 
    Math.min(24 * 1024 * 1024, options.maxText * 4) : // Limit bytes proportionally to text if specified
    24 * 1024 * 1024 // 24MB default
  );
  const maxText = options.maxText ?? 128 * 1024; // 128KB default for text extraction
  
  if (!Number.isSafeInteger(defaultMaxBytes) || defaultMaxBytes < 1 || defaultMaxBytes > hardBytes || 
      !Number.isSafeInteger(maxText) || maxText < 1 || maxText > 4 * 1024 * 1024) { // Increased max text to 4MB
    throw new RangeError("Límites de adjunto inválidos.");
  }
  
  const root = realpathSync(options.root);
  const authorized = options.allowOutsideWorkspace ? realpathSync(resolve(root, file)) : canonicalFile(root, file);
  if (sensitivePath(file) || sensitivePath(relative(root, authorized))) throw new Error("Ruta de adjunto reservada para credenciales.");
  
  const bytes = readBounded(authorized, defaultMaxBytes);
  const name = basename(authorized);
  const detected = classify(name, bytes);
  
  const references: AttachmentReference[] = [];
  const limitations: string[] = [];
  let text = detected.text;
  
  if (detected.archive) {
    const lines: string[] = [];
    let used = 0;
    
    // Adjust entry limit based on archive type
    const officeEntryLimit = detected.office ? 2 * 1024 * 1024 : 1024 * 1024; // 2MB for office, 1MB for others
    const maxArchiveEntries = 4096; // Increased from 2048
    
    // Handle shared strings for Excel files
    const shared = detected.office === "xlsx" ? detected.archive.find((entry) => entry.name === "xl/sharedStrings.xml") : undefined;
    const strings = detected.office === "xlsx" ? spreadsheetStrings(shared && shared.size <= officeEntryLimit ? shared : undefined) : undefined;
    
    if (shared && shared.size > officeEntryLimit) {
      limitations.push("La tabla de cadenas supera el límite local.");
    }
    
    // Determine which files to process based on archive type
    const officeParts = detected.office === "docx" ? /^word\/(?:document|header\d+|footer\d+|footnotes|endnotes)\.xml$/ :
      detected.office === "pptx" ? /^ppt\/slides\/slide\d+\.xml$/ : 
      detected.office === "xlsx" ? /^xl\/worksheets\/sheet\d+\.xml$/ : /.*/;
      
    const files = detected.office ? 
      detected.archive.filter((entry) => officeParts.test(entry.name)).slice(0, maxArchiveEntries) : 
      detected.archive.slice(0, maxArchiveEntries);
      
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    
    for (const entry of sorted) {
      // Skip sensitive paths
      if (sensitivePath(entry.name)) {
        if (!limitations.includes("Algunas entradas de credenciales se omitieron.")) {
          limitations.push("Algunas entradas de credenciales se omitieron.");
        }
        continue;
      }
      
      // Check if we've exceeded text budget
      if (maxText - used < 1) {
        limitations.push("Restan entradas fuera del presupuesto de texto.");
        break;
      }
      
      // Extract text from entry
      let value: string | undefined;
      try {
        if (detected.office) {
          // For Office files, use specialized extraction
          if (entry.size <= officeEntryLimit) {
            value = officeText(entry, strings);
          }
        } else {
          // For other archives, try general text extraction
          if (entry.size <= maxText) {
            value = textFrom(entry.read());
          }
        }
      } catch (error) {
        // Handle corrupted or malformed entries gracefully
        limitations.push(`Entrada dañada o malformada: ${entry.name}`);
        value = undefined;
      }
      
      const heading = "[" + entry.name + "]\n";
      const block = heading + (value ?? "Solo metadatos (" + entry.size + " bytes).") + "\n";
      lines.push(block.slice(0, maxText - used));
      
      references.push({
        source: entry.name,
        coverage: value === undefined ? "metadata" : !!detected.office || block.length > maxText - used ? "partial" : "full",
        ...(detected.office === "pptx" ? { page: Number(/slide(\d+)/.exec(entry.name)?.[1]) } : {}),
      });
      
      used += Math.min(block.length, maxText - used);
    }
    
    text = lines.join("");
    
    if (detected.office) {
      limitations.push("Extracción de texto estructural: puede omitir diseño, objetos, imágenes o valores calculados no guardados.");
    } else if (references.some((entry) => entry.coverage !== "full")) {
      limitations.push("El archivo comprimido contiene datos que no se incluyeron íntegramente.");
    }
  } else if (text !== undefined) {
    references.push({ source: name, coverage: text.length > maxText ? "partial" : "full" });
    if (text.length > maxText) {
      const originalLength = text.length;
      text = text.slice(0, maxText);
      limitations.push(`Texto truncado por el límite local (${originalLength} -> ${text.length} caracteres).`);
    }
  } else {
    // For binary files, try to extract any text that might be embedded
    try {
      const decodedText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      if (decodedText && !/[\x00-\x08\x0B\x0C\x0E-\x1F]{3}/.test(decodedText)) {
        // If we can decode some readable text without too many consecutive control chars
        const trimmedText = decodedText.substring(0, Math.min(maxText, decodedText.length));
        if (trimmedText.trim()) {
          text = trimmedText;
          references.push({ source: name, coverage: trimmedText.length < decodedText.length ? "partial" : "full" });
          if (trimmedText.length < decodedText.length) {
            limitations.push("Texto parcialmente extraído de archivo binario.");
          }
        }
      }
    } catch {
      // Ignore errors in text extraction from binary files
    }
    
    // Always add metadata reference for non-text files
    if (!text) {
      references.push({ source: name, coverage: "metadata" });
      limitations.push("Se detectó el formato mediante su cabecera. El significado del contenido aún no se ha analizado.");
    }
  }
  
  // Calculate SHA256 hash
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(bytes);
  const sha256 = hasher.digest("hex");
  
  return {
    name, 
    size: bytes.length, 
    bytes, 
    sha256,
    mime: detected.mime, 
    kind: detected.kind, 
    text, 
    references, 
    limitations,
  };
}

export type AttachmentRoute =
  | { type: "local"; attachment: Attachment; text: string }
  | { type: "provider"; attachment: Attachment; profile: AttachmentProfile }
  | { type: "blocked"; reason: string };

export function routeAttachment(attachment: Attachment, profiles: readonly AttachmentProfile[], options: {
  primary?: string;
  authorize?: (profile: AttachmentProfile, attachment: Attachment, transmission: "text" | "original") => boolean;
  preferOriginal?: boolean;
} = {}): AttachmentRoute {
  const permit = (profile: AttachmentProfile, transmission: "text" | "original") => 
    profile.remote === false || options.authorize?.(profile, attachment, transmission) === true;
    
  const primary = profiles.find(({ id }) => id === options.primary);
  
  // Check if primary profile is required but not found
  if (options.primary !== undefined && !primary) {
    return { type: "blocked", reason: "El perfil principal no está configurado." };
  }
  
  // Prefer sending extracted text when available and not overridden
  if (attachment.text !== undefined && !options.preferOriginal) {
    if (primary && !permit(primary, "text")) {
      return { type: "blocked", reason: "Falta autorizar el envío del texto extraído al perfil principal." };
    }
    return { type: "local", attachment, text: attachment.text };
  }
  
  // Order profiles with primary first if specified
  const ordered = primary ? [primary, ...profiles.filter(({ id }) => id !== primary.id)] : [...profiles];
  
  // Find compatible profiles that can handle this attachment
  const compatible = ordered.filter((entry) => 
    // Profile must support the attachment's modality
    entry.modalities.includes(attachment.kind) && 
    // Profile must allow attachments of this size
    (entry.maxAttachmentBytes ?? hardBytes) >= attachment.size &&
    // If profile specifies MIME types, attachment must match one
    (!entry.mimeTypes || entry.mimeTypes.includes(attachment.mime))
  );
  
  // Find first authorized compatible profile
  const profile = compatible.find((entry) => permit(entry, "original"));
  
  // Return appropriate routing result
  if (!profile) {
    return { 
      type: "blocked", 
      reason: compatible.length ? 
        "Falta autorizar la transferencia a un perfil compatible." : 
        "No hay un perfil compatible con el formato y tamaño del adjunto." 
    };
  }
  
  return { type: "provider", attachment, profile };
}