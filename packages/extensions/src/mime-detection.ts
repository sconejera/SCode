import { extname } from "node:path";

// Tipos MIME extendidos basados en extensiones
const mimeTypes: Record<string, string> = {
  // Text and code formats
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".rst": "text/prs.fallenstein.rst",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  
  // Configuration and data
  ".json": "application/json",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".toml": "application/toml",
  ".xml": "application/xml",
  ".ini": "text/plain",
  ".cfg": "text/plain",
  ".conf": "text/plain",
  
  // Programming languages
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".cjs": "application/javascript",
  ".ts": "text/typescript",
  ".tsx": "text/typescript", 
  ".jsx": "text/jsx",
  ".py": "text/x-python",
  ".rs": "text/rust",
  ".go": "text/x-go",
  ".java": "text/x-java-source",
  ".kt": "text/x-kotlin",
  ".c": "text/x-c",
  ".cc": "text/x-c++",
  ".cpp": "text/x-c++",
  ".cxx": "text/x-c++",
  ".h": "text/x-c",
  ".hpp": "text/x-c++",
  ".cs": "text/x-csharp",
  ".rb": "text/x-ruby",
  ".php": "text/x-php",
  ".swift": "text/x-swift",
  ".sql": "application/sql",
  ".sh": "application/x-sh",
  ".bash": "application/x-sh",
  ".ps1": "text/x-powershell",
  
  // Markup and styling
  ".html": "text/html",
  ".htm": "text/html",
  ".xhtml": "application/xhtml+xml",
  ".css": "text/css",
  ".scss": "text/x-scss",
  ".sass": "text/x-sass",
  ".less": "text/x-less",
  
  // Documents
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  
  // Images
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".ico": "image/vnd.microsoft.icon",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  
  // Audio
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  
  // Video
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  
  // Archives
  ".zip": "application/zip",
  ".tar": "application/x-tar",
  ".gz": "application/gzip",
  ".rar": "application/vnd.rar",
  ".7z": "application/x-7z-compressed",
};

/**
 * Detect MIME type from file extension with extended format support
 */
export function detectMimeFromExtension(filename: string): string {
  const ext = extname(filename).toLowerCase();
  return mimeTypes[ext] || "application/octet-stream";
}

/**
 * Enhanced MIME detection combining signature and extension detection
 */
export function detectMimeEnhanced(filename: string, bytes: Buffer): { mime: string; kind: string } {
  // Signature-based detection (existing implementation enhanced)
  const at = (offset: number, value: string) => bytes.subarray(offset, offset + value.length).toString("latin1") === value;
  
  // PDF detection
  if (at(0, "%PDF-")) return { mime: "application/pdf", kind: "document" };
  
  // Image formats
  if (at(0, "\x89PNG\x0D\x0A\x1A\x0A")) return { mime: "image/png", kind: "image" };
  if (at(0, "\xFF\xD8\xFF")) return { mime: "image/jpeg", kind: "image" };
  if (at(0, "GIF87a") || at(0, "GIF89a")) return { mime: "image/gif", kind: "image" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { mime: "image/webp", kind: "image" };
  if (at(0, "BM") && bytes.length >= 54) return { mime: "image/bmp", kind: "image" };
  
  // Audio formats
  if (at(0, "RIFF") && at(8, "WAVE")) return { mime: "audio/wav", kind: "audio" };
  if (at(0, "fLaC")) return { mime: "audio/flac", kind: "audio" };
  if (at(0, "ID3") || (bytes.length >= 4 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0 && (bytes[2]! & 0xf0) !== 0xf0)) return { mime: "audio/mpeg", kind: "audio" };
  if (at(0, "OggS")) return { mime: "audio/ogg", kind: "audio" };
  
  // Container-based detection
  if (at(4, "ftyp")) {
    const brand = bytes.subarray(8, 12).toString("latin1");
    if (["M4A ", "M4B ", "F4A ", "F4B "].includes(brand)) return { mime: "audio/mp4", kind: "audio" };
    if (["qt  ", "moov"].includes(brand)) return { mime: "video/quicktime", kind: "video" };
    return { mime: "video/mp4", kind: "video" };
  }
  
  // Matroska/WebM
  if (at(0, "\x1A\x45\xDF\xA3")) {
    const slice = bytes.subarray(0, Math.min(4096, bytes.length));
    return { 
      mime: slice.includes(Buffer.from("webm")) ? "video/webm" : "video/x-matroska",
      kind: "video"
    };
  }
  
  // AVI files
  if (at(0, "RIFF") && at(8, "AVI ")) return { mime: "video/x-msvideo", kind: "video" };
  
  // Archive formats
  if (at(0, "PK\x03\x04") || at(0, "PK\x05\x06") || at(0, "PK\x07\x08")) return { mime: "application/zip", kind: "archive" };
  if (at(257, "ustar\x20\x20\x00")) return { mime: "application/x-tar", kind: "archive" };
  if (at(257, "ustar\x00")) return { mime: "application/x-tar", kind: "archive" };
  if (at(0, "\x1F\x8B")) return { mime: "application/gzip", kind: "archive" };
  
  // Extension-based fallback with enhanced coverage
  const mime = detectMimeFromExtension(filename);
  const kind = determineKindFromMime(mime);
  
  return { mime, kind };
}

/**
 * Determine attachment kind from MIME type
 */
function determineKindFromMime(mime: string): string {
  if (mime.startsWith("text/") || mime === "application/json" || mime === "application/yaml" || mime === "application/toml" || mime === "application/xml") {
    return "text";
  }
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return "document";
  }
  if (mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || mime === "text/csv" || mime === "text/tab-separated-values") {
    return "spreadsheet";
  }
  if (mime.startsWith("application/") && (mime.includes("zip") || mime.includes("tar") || mime.includes("gzip"))) {
    return "archive";
  }
  if (mime === "application/javascript" || mime === "text/typescript" || mime === "text/x-python" || mime.startsWith("text/x-")) {
    return "code";
  }
  return "binary";
}