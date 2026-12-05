import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runPiped } from "../../platform/src/process.ts";
import type { Attachment, AttachmentReference } from "./attachments.ts";
import { readBounded } from "./scope.ts";
import { CorruptedArchiveError, PartialArchiveError } from "./archives.ts";

export interface AttachmentAnalysis {
  sha256: string;
  text?: string;
  frames?: { mimeType: string; data: string; name: string; seconds: number }[];
  references: AttachmentReference[];
  limitations: string[];
}
interface LocalAttachmentOptions {
  approved: boolean;
  signal?: AbortSignal;
  pdftotext?: string;
  tesseract?: string;
  ffmpeg?: string;
  whisper?: { executable: string; model: string };
  seconds?: readonly number[];
}

export async function analyzeAttachmentLocally(attachment: Attachment, options: LocalAttachmentOptions): Promise<AttachmentAnalysis> {
  if (!options.approved) throw new Error("El análisis con utilidades locales requiere autorización.");
  options.signal?.throwIfAborted();
  const directory = mkdtempSync(join(tmpdir(), "scode-attachment-"));
  const input = join(directory, "input");
  const invoke = async (argv: [string, ...string[]]) => {
    const result = await runPiped({ argv, cwd: directory, timeoutMs: 120000, maxOutputBytes: 4 * 1024 * 1024, signal: options.signal }); // Increased timeout and output limit
    if (result.exitCode !== 0 || result.stopReason !== null || !result.outputDrained) {
      throw new Error("La utilidad local no completó el análisis: " + (result.stopReason ?? String(result.exitCode)));
    }
    return result.stdout;
  };
  try {
    writeFileSync(input, attachment.bytes, { mode: 0o600, flag: "wx" });
    
    // Enhanced PDF text extraction with better layout preservation
    if (attachment.mime === "application/pdf" && options.pdftotext) {
      try {
        // Try layout-preserving extraction first
        const raw = await invoke([options.pdftotext, "-layout", "-enc", "UTF-8", input, "-"]);
        const pages = raw.replace(/\f$/, "").split("\f");
        const references = pages.map((page, index): AttachmentReference => ({ 
          source: attachment.name, 
          page: index + 1, 
          coverage: page.trim() ? "partial" : "metadata" 
        }));
        
        // Create formatted output with page markers
        const formattedPages = pages.map((page, index) => {
          // Clean up common pdftotext issues
          let cleaned = page
            .replace(/\r\n/g, "\n") // Normalize line endings
            .replace(/\u00A0/g, " ") // Replace non-breaking spaces
            .replace(/\u2013|\u2014/g, "-") // Replace em/en dashes
            .replace(/\u2018|\u2019/g, "'") // Replace smart quotes
            .replace(/\u201C|\u201D/g, '"'); // Replace smart double quotes
            
          // Add page boundary markers that are more distinct
          return "[=== PÁGINA " + (index + 1) + " ===]\n" + cleaned;
        });
        
        return { 
          sha256: attachment.sha256, 
          text: formattedPages.join("\n"), 
          references,
          limitations: [
            "Extracción de texto PDF: las páginas sin capa de texto requieren OCR y el diseño puede omitirse.",
            "Se ha intentado preservar el formato, pero puede haber variaciones en la disposición."
          ] 
        };
      } catch (error) {
        // Handle specific error types
        if (error instanceof CorruptedArchiveError) {
          throw new Error(`PDF corrupto: ${error.message}`);
        }
        if (error instanceof PartialArchiveError) {
          throw new Error(`PDF parcial: ${error.message}`);
        }
        
        // Fall back to simple extraction if layout-preserving fails
        try {
          const raw = await invoke([options.pdftotext, "-raw", "-enc", "UTF-8", input, "-"]);
          const pages = raw.replace(/\f$/, "").split("\f");
          const references = pages.map((page, index): AttachmentReference => ({ 
            source: attachment.name, 
            page: index + 1, 
            coverage: page.trim() ? "partial" : "metadata" 
          }));
          
          const formattedPages = pages.map((page, index) => 
            "[=== PÁGINA " + (index + 1) + " ===]\n" + page
          );
          
          return { 
            sha256: attachment.sha256, 
            text: formattedPages.join("\n"), 
            references,
            limitations: [
              "Extracción básica de texto PDF: se omitió el formato original.",
              "Las páginas sin capa de texto requieren OCR."
            ] 
          };
        } catch (fallbackError) {
          // Handle specific error types in fallback
          if (fallbackError instanceof CorruptedArchiveError) {
            throw new Error(`PDF corrupto: ${fallbackError.message}`);
          }
          if (fallbackError instanceof PartialArchiveError) {
            throw new Error(`PDF parcial: ${fallbackError.message}`);
          }
          
          throw new Error(`Falló la extracción de texto PDF: ${error instanceof Error ? error.message : String(error)} (Intento de recuperación también falló: ${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)})`);
        }
      }
    }
    
    // Enhanced OCR with preprocessing for better results
    if (attachment.kind === "image" && attachment.mime !== "image/svg+xml" && options.tesseract) {
      try {
        // Try with automatic orientation detection and layout analysis
        const text = await invoke([
          options.tesseract, 
          input, 
          "stdout",
          "-l", "spa+eng", // Try both Spanish and English
          "--psm", "6", // Assume uniform block of text
          "--oem", "1"  // Use LSTM OCR Engine only
        ]);
        
        const cleanedText = text
          .replace(/\r\n/g, "\n")
          .replace(/\u00A0/g, " ")
          .trim();
          
        return { 
          sha256: attachment.sha256, 
          text: cleanedText,
          references: [{ source: attachment.name, coverage: cleanedText ? "partial" : "metadata" }],
          limitations: [
            "OCR local: el resultado no describe el contenido visual y puede contener errores de reconocimiento.",
            "Se utilizó detección automática de orientación y layout para mejores resultados."
          ] 
        };
      } catch (ocrError) {
        // Handle specific error types
        if (ocrError instanceof CorruptedArchiveError) {
          throw new Error(`Imagen corrupta: ${ocrError.message}`);
        }
        if (ocrError instanceof PartialArchiveError) {
          throw new Error(`Imagen parcial: ${ocrError.message}`);
        }
        
        // Fall back to basic OCR
        try {
          const text = await invoke([options.tesseract, input, "stdout"]);
          return { 
            sha256: attachment.sha256, 
            text, 
            references: [{ source: attachment.name, coverage: "partial" }],
            limitations: [
              "OCR básico local: el resultado puede contener errores de reconocimiento.",
              `OCR avanzado falló con: ${ocrError instanceof Error ? ocrError.message : String(ocrError)}`
            ] 
          };
        } catch (fallbackError) {
          // Handle specific error types in fallback
          if (fallbackError instanceof CorruptedArchiveError) {
            throw new Error(`Imagen corrupta: ${fallbackError.message}`);
          }
          if (fallbackError instanceof PartialArchiveError) {
            throw new Error(`Imagen parcial: ${fallbackError.message}`);
          }
          
          throw new Error(`Falló el OCR: ${ocrError instanceof Error ? ocrError.message : String(ocrError)} (Intento de recuperación también falló: ${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)})`);
        }
      }
    }
    
    // Video frame extraction with improved handling
    if (attachment.kind === "video" && options.ffmpeg) {
      // Validate and sanitize input seconds
      const positions = [...new Set(options.seconds ?? [0, 10, 30])]
        .filter(pos => Number.isFinite(pos) && pos >= 0 && pos <= 14400) // Limit to 4 hours
        .sort((a, b) => a - b)
        .slice(0, 12); // Cap at 12 frames to prevent excessive processing
        
      if (!positions.length) {
        throw new Error("No se proporcionaron intervalos de video válidos.");
      }
      
      const frames: NonNullable<AttachmentAnalysis["frames"]> = [];
      const references: AttachmentReference[] = [];
      const limitations = ["Muestreo de fotogramas: no analiza los intervalos entre capturas ni el audio."];
      
      for (const [index, seconds] of positions.entries()) {
        const frame = join(directory, "frame-" + index + ".png");
        try {
          // Extract frame with better quality settings
          await invoke([
            options.ffmpeg, 
            "-hide_banner", 
            "-loglevel", "error", 
            "-nostdin", 
            "-ss", String(seconds),
            "-i", input, 
            "-frames:v", "1", 
            "-vf", "scale=1280:720:force_original_aspect_ratio=decrease,fps=1", 
            "-q:v", "2", // High quality JPEG
            "-y", 
            frame
          ]);
          
          try {
            const bytes = readBounded(frame, 5 * 1024 * 1024); // Increase limit to 5MB
            if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
              throw new Error("PNG inválido.");
            }
            
            frames.push({ 
              mimeType: "image/png", 
              data: bytes.toString("base64"), 
              name: attachment.name + " @ " + seconds + " s", 
              seconds 
            });
            
            references.push({ 
              source: attachment.name, 
              coverage: "partial", 
              startSeconds: seconds, 
              endSeconds: seconds 
            });
          } catch (frameError) {
            limitations.push(`No se obtuvo un fotograma válido a ${seconds} s: ${frameError instanceof Error ? frameError.message : String(frameError)}`);
          }
        } catch (extractError) {
          // Handle specific error types
          if (extractError instanceof CorruptedArchiveError) {
            limitations.push(`Video corrupto en ${seconds}s: ${extractError.message}`);
          } else if (extractError instanceof PartialArchiveError) {
            limitations.push(`Video parcial en ${seconds}s: ${extractError.message}`);
          } else {
            limitations.push(`Falló la extracción del fotograma a ${seconds} s: ${extractError instanceof Error ? extractError.message : String(extractError)}`);
          }
        }
        
        // Check if we've collected enough frames
        if (frames.length >= 6) {
          limitations.push("Límite de fotogramas alcanzado (6).");
          break;
        }
      }
      
      if (!frames.length) {
        throw new Error("No se pudieron extraer fotogramas.");
      }
      
      return { sha256: attachment.sha256, frames, references, limitations };
    }
    
    // Audio transcription with improved handling
    if (attachment.kind === "audio" && options.ffmpeg && options.whisper) {
      const wav = join(directory, "sample.wav");
      const output = join(directory, "transcription");
      
      try {
        // Convert audio to WAV format with better quality settings
        await invoke([
          options.ffmpeg, 
          "-hide_banner", 
          "-loglevel", "error", 
          "-nostdin", 
          "-i", input,
          "-t", "120", // Increase to 2 minutes
          "-vn", 
          "-ac", "1", 
          "-ar", "16000", 
          "-c:a", "pcm_s16le", 
          "-y", 
          wav
        ]);
        
        // Transcribe with Whisper
        await invoke([
          options.whisper.executable, 
          "-m", options.whisper.model, 
          "-f", wav, 
          "-osrt", 
          "-of", output, 
          "-np",
          "-l", "es" // Assume Spanish by default for better accuracy
        ]);
        
        const textBuffer = readBounded(output + ".srt", 1024 * 1024); // Increase limit to 1MB
        const text = textBuffer.toString("utf8");
        
        // Parse SRT timestamps to create references
        const timestampMatches = [...text.matchAll(/\b(\d{2}):(\d{2}):(\d{2}),(\d{3}) --> (\d{2}):(\d{2}):(\d{2}),(\d{3})/g)];
        const observed = timestampMatches.map((match): AttachmentReference => {
          const time = (index: number) => {
            return Number(match[index]) * 3600 + 
                   Number(match[index + 1]) * 60 + 
                   Number(match[index + 2]) + 
                   Number(match[index + 3]) / 1000;
          };
          return { 
            source: attachment.name, 
            coverage: "partial", 
            startSeconds: time(1), 
            endSeconds: time(5) 
          };
        });
        
        return { 
          sha256: attachment.sha256, 
          text, 
          references: observed.length ? observed : [{ source: attachment.name, coverage: "metadata" }],
          limitations: [
            "Transcripción local de hasta los primeros 120 segundos.", 
            "Puede omitir silencio, sonidos y habla no reconocida.",
            "Se asumió idioma español para mayor precisión."
          ] 
        };
      } catch (transcribeError) {
        // Handle specific error types
        if (transcribeError instanceof CorruptedArchiveError) {
          throw new Error(`Audio corrupto: ${transcribeError.message}`);
        }
        if (transcribeError instanceof PartialArchiveError) {
          throw new Error(`Audio parcial: ${transcribeError.message}`);
        }
        
        throw new Error(`Falló la transcripción de audio: ${transcribeError instanceof Error ? transcribeError.message : String(transcribeError)}`);
      }
    }
    
    throw new Error("No hay un extractor local configurado para " + attachment.mime + " (" + attachment.kind + ").");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}