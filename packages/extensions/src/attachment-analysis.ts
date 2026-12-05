import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runPiped } from "../../platform/src/process.ts";
import type { Attachment, AttachmentReference } from "./attachments.ts";
import { readBounded } from "./scope.ts";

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
    const result = await runPiped({ argv, cwd: directory, timeoutMs: 60000, maxOutputBytes: 256 * 1024, signal: options.signal });
    if (result.exitCode !== 0 || result.stopReason !== null || !result.outputDrained) {
      throw new Error("La utilidad local no completó el análisis: " + (result.stopReason ?? String(result.exitCode)));
    }
    return result.stdout;
  };
  try {
    writeFileSync(input, attachment.bytes, { mode: 0o600, flag: "wx" });
    if (attachment.mime === "application/pdf" && options.pdftotext) {
      const raw = await invoke([options.pdftotext, "-layout", "-enc", "UTF-8", input, "-"]);
      const pages = raw.replace(/\f$/, "").split("\f");
      const references = pages.map((page, index): AttachmentReference => ({ source: attachment.name, page: index + 1, coverage: page.trim() ? "partial" : "metadata" }));
      return { sha256: attachment.sha256, text: pages.map((page, index) => "[página " + (index + 1) + "]\n" + page).join("\n"), references,
        limitations: ["Extracción de texto PDF: las páginas sin capa de texto requieren OCR y el diseño puede omitirse."] };
    }
    if (attachment.kind === "image" && attachment.mime !== "image/svg+xml" && options.tesseract) {
      const text = await invoke([options.tesseract, input, "stdout"]);
      return { sha256: attachment.sha256, text, references: [{ source: attachment.name, coverage: "partial" }],
        limitations: ["OCR local: el resultado no describe el contenido visual y puede contener errores de reconocimiento."] };
    }
    if (attachment.kind === "video" && options.ffmpeg) {
      const positions = [...new Set(options.seconds ?? [0, 10, 30])].sort((a, b) => a - b);
      if (!positions.length || positions.length > 6 || positions.some((position) => !Number.isFinite(position) || position < 0 || position > 36000)) {
        throw new Error("Intervalos de video inválidos.");
      }
      const frames: NonNullable<AttachmentAnalysis["frames"]> = [];
      const references: AttachmentReference[] = [];
      const limitations = ["Muestreo de fotogramas: no analiza los intervalos entre capturas ni el audio."];
      for (const [index, seconds] of positions.entries()) {
        const frame = join(directory, "frame-" + index + ".png");
        await invoke([options.ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-ss", String(seconds),
          "-i", input, "-frames:v", "1", "-vf", "scale=960:960:force_original_aspect_ratio=decrease", "-y", frame]);
        try {
          const bytes = readBounded(frame, 3 * 1024 * 1024);
          if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("PNG inválido.");
          frames.push({ mimeType: "image/png", data: bytes.toString("base64"), name: attachment.name + " @ " + seconds + " s", seconds });
          references.push({ source: attachment.name, coverage: "partial", startSeconds: seconds, endSeconds: seconds });
        } catch {
          limitations.push("No se obtuvo un fotograma válido a " + seconds + " s.");
        }
      }
      if (!frames.length) throw new Error("No se pudieron extraer fotogramas.");
      return { sha256: attachment.sha256, frames, references, limitations };
    }
    if (attachment.kind === "audio" && options.ffmpeg && options.whisper) {
      const wav = join(directory, "sample.wav");
      const output = join(directory, "transcription");
      await invoke([options.ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-i", input,
        "-t", "60", "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-y", wav]);
      await invoke([options.whisper.executable, "-m", options.whisper.model, "-f", wav, "-osrt", "-of", output, "-np"]);
      const text = readBounded(output + ".srt", 256 * 1024).toString("utf8");
      const observed = [...text.matchAll(/\b(\d{2}):(\d{2}):(\d{2}),(\d{3}) --> (\d{2}):(\d{2}):(\d{2}),(\d{3})/g)].map((match): AttachmentReference => {
        const time = (index: number) => Number(match[index]) * 3600 + Number(match[index + 1]) * 60 + Number(match[index + 2]) + Number(match[index + 3]) / 1000;
        return { source: attachment.name, coverage: "partial", startSeconds: time(1), endSeconds: time(5) };
      });
      return { sha256: attachment.sha256, text, references: observed.length ? observed : [{ source: attachment.name, coverage: "metadata" }],
        limitations: ["Transcripción local de hasta los primeros 60 segundos. Puede omitir silencio, sonidos y habla no reconocida."] };
    }
    throw new Error("No hay un extractor local configurado para " + attachment.mime + ".");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
