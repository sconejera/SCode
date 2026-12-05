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
const hardBytes = 64 * 1024 * 1024;
const code = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".rs", ".go", ".java", ".kt", ".c", ".cc", ".cpp", ".h", ".hpp", ".cs", ".rb", ".php", ".swift", ".sql", ".html", ".css", ".sh", ".ps1", ".toml", ".yaml", ".yml", ".xml"]);

function textFrom(bytes: Buffer): string | undefined {
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le", { fatal: true }).decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be", { fatal: true }).decode(bytes);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text) ? undefined : text;
  } catch {
    return undefined;
  }
}

function classify(file: string, bytes: Buffer): Classified {
  const at = (offset: number, value: string) => bytes.subarray(offset, offset + value.length).toString("latin1") === value;
  if (at(0, "%PDF-")) return { kind: "document", mime: "application/pdf" };
  if (at(0, "\x89PNG\x0D\x0A\x1A\x0A")) return { kind: "image", mime: "image/png" };
  if (at(0, "\xFF\xD8\xFF")) return { kind: "image", mime: "image/jpeg" };
  if (at(0, "GIF87a") || at(0, "GIF89a")) return { kind: "image", mime: "image/gif" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { kind: "image", mime: "image/webp" };
  if (at(0, "RIFF") && at(8, "WAVE")) return { kind: "audio", mime: "audio/wav" };
  if (at(0, "fLaC")) return { kind: "audio", mime: "audio/flac" };
  if (at(0, "ID3") || (bytes.length >= 4 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0 && (bytes[2]! & 0xf0) !== 0xf0)) return { kind: "audio", mime: "audio/mpeg" };
  if (at(0, "OggS")) return { kind: "audio", mime: "audio/ogg" };
  if (at(4, "ftyp")) {
    if (at(8, "M4A ") || at(8, "M4B ")) return { kind: "audio", mime: "audio/mp4" };
    if (at(8, "qt  ")) return { kind: "video", mime: "video/quicktime" };
    return { kind: "video", mime: "video/mp4" };
  }
  if (at(0, "\x1A\x45\xDF\xA3")) return { kind: "video", mime: bytes.subarray(0, 4096).includes(Buffer.from("webm")) ? "video/webm" : "video/x-matroska" };
  if (at(0, "PK\x03\x04") || at(0, "PK\x05\x06")) {
    const archive = zipEntries(bytes);
    const names = new Set(archive.map(({ name }) => name));
    if (names.has("[Content_Types].xml")) {
      if (names.has("word/document.xml")) return { kind: "document", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", archive, office: "docx" };
      if (names.has("ppt/presentation.xml")) return { kind: "document", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", archive, office: "pptx" };
      if (names.has("xl/workbook.xml")) return { kind: "spreadsheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", archive, office: "xlsx" };
    }
    return { kind: "archive", mime: "application/zip", archive };
  }
  if (at(257, "ustar") || at(0, "\x1F\x8B")) {
    return { kind: "archive", mime: at(257, "ustar") ? "application/x-tar" : "application/gzip", archive: tarEntries(bytes, at(0, "\x1F\x8B")) };
  }
  const text = textFrom(bytes);
  if (text !== undefined) {
    if (/^\s*(?:<\?xml[^>]*\?>\s*)?<svg(?:\s|>)/i.test(text)) return { kind: "image", mime: "image/svg+xml" };
    if (extname(file).toLowerCase() === ".json") {
      try { JSON.parse(text); return { kind: "text", mime: "application/json", text }; } catch { /* Preserve unparseable source as plain text. */ }
    }
    const extension = extname(file).toLowerCase();
    if ([".csv", ".tsv"].includes(extension) && (text.includes(extension === ".csv" ? "," : "\t") || !text.trim())) return { kind: "spreadsheet", mime: extension === ".csv" ? "text/csv" : "text/tab-separated-values", text };
    return { kind: code.has(extension) ? "code" : "text", mime: "text/plain", text };
  }
  return { kind: "binary", mime: "application/octet-stream" };
}

export function loadAttachment(file: string, options: LoadOptions): Attachment {
  const maxBytes = options.maxBytes ?? 24 * 1024 * 1024;
  const maxText = options.maxText ?? 128 * 1024;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > hardBytes || !Number.isSafeInteger(maxText) || maxText < 1 || maxText > 1024 * 1024) {
    throw new RangeError("Límites de adjunto inválidos.");
  }
  const root = realpathSync(options.root);
  const authorized = options.allowOutsideWorkspace ? realpathSync(resolve(root, file)) : canonicalFile(root, file);
  if (sensitivePath(file) || sensitivePath(relative(root, authorized))) throw new Error("Ruta de adjunto reservada para credenciales.");
  const bytes = readBounded(authorized, maxBytes);
  const name = basename(authorized);
  const detected = classify(name, bytes);
  const references: AttachmentReference[] = [];
  const limitations: string[] = [];
  let text = detected.text;
  if (detected.archive) {
    const lines: string[] = [];
    let used = 0;
    const shared = detected.archive.find((entry) => entry.name === "xl/sharedStrings.xml");
    const officeEntryLimit = 1024 * 1024;
    const strings = detected.office === "xlsx" ? spreadsheetStrings(shared && shared.size <= officeEntryLimit ? shared : undefined) : undefined;
    if (shared && shared.size > officeEntryLimit) limitations.push("La tabla de cadenas supera el límite local.");
    const officeParts = detected.office === "docx" ? /^word\/(?:document|header\d+|footer\d+|footnotes|endnotes)\.xml$/ :
      detected.office === "pptx" ? /^ppt\/slides\/slide\d+\.xml$/ : /^xl\/worksheets\/sheet\d+\.xml$/;
    const files = detected.office ? detected.archive.filter((entry) => officeParts.test(entry.name)) : detected.archive;
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    for (const entry of sorted) {
      if (sensitivePath(entry.name)) {
        if (!limitations.includes("Algunas entradas de credenciales se omitieron.")) limitations.push("Algunas entradas de credenciales se omitieron.");
        continue;
      }
      if (maxText - used < 1) {
        limitations.push("Restan entradas fuera del presupuesto de texto.");
        break;
      }
      const value = detected.office ? (entry.size <= officeEntryLimit ? officeText(entry, strings) : undefined) : entry.size <= maxText ? textFrom(entry.read()) : undefined;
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
    if (detected.office) limitations.push("Extracción de texto estructural: puede omitir diseño, objetos, imágenes o valores calculados no guardados.");
    else if (references.some((entry) => entry.coverage !== "full")) limitations.push("El archivo comprimido contiene datos que no se incluyeron íntegramente.");
  } else if (text !== undefined) {
    references.push({ source: name, coverage: text.length > maxText ? "partial" : "full" });
    if (text.length > maxText) {
      text = text.slice(0, maxText);
      limitations.push("Texto truncado por el límite local.");
    }
  } else {
    references.push({ source: name, coverage: "metadata" });
    limitations.push("Se detectó el formato mediante su cabecera. El significado del contenido aún no se ha analizado.");
  }
  return {
    name, size: bytes.length, bytes, sha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
    mime: detected.mime, kind: detected.kind, text, references, limitations,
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
  const permit = (profile: AttachmentProfile, transmission: "text" | "original") => profile.remote === false || options.authorize?.(profile, attachment, transmission) === true;
  const primary = profiles.find(({ id }) => id === options.primary);
  if (options.primary !== undefined && !primary) return { type: "blocked", reason: "El perfil principal no está configurado." };
  if (attachment.text !== undefined && !options.preferOriginal) {
    if (primary && !permit(primary, "text")) return { type: "blocked", reason: "Falta autorizar el envío del texto extraído al perfil principal." };
    return { type: "local", attachment, text: attachment.text };
  }
  const ordered = primary ? [primary, ...profiles.filter(({ id }) => id !== primary.id)] : [...profiles];
  const compatible = ordered.filter((entry) => entry.modalities.includes(attachment.kind) && (entry.maxAttachmentBytes ?? hardBytes) >= attachment.size
    && (!entry.mimeTypes || entry.mimeTypes.includes(attachment.mime)));
  const profile = compatible.find((entry) => permit(entry, "original"));
  if (!profile) return { type: "blocked", reason: compatible.length ? "Falta autorizar la transferencia a un perfil compatible." : "No hay un perfil compatible con el formato y tamaño del adjunto." };
  return { type: "provider", attachment, profile };
}
