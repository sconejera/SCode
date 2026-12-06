import type { JsonObject, Tool, ToolContext, ToolResult } from "../../core/src/contracts.ts";

const providers = { google: "Google", duckduckgo: "DuckDuckGo Instant Answers", brave: "Brave Search" };
type Provider = keyof typeof providers;
type ContentType = "web" | "news" | "images" | "videos";

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function address(value: unknown): URL {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) throw new Error("URL no válida.");
  const url = new URL(value.trim());
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Se requiere una URL HTTP(S) sin credenciales.");
  }
  return url;
}

function snippet(value: unknown, limit = 800): string {
  return typeof value === "string" ? value.replace(/<[^>]+>/gu, "").slice(0, limit) : "";
}

function result(entry: unknown, engine: Provider, type: ContentType): JsonObject[] {
  const item = object(entry);
  const label = engine === "duckduckgo" ? item.Text : item.title;
  const description = engine === "duckduckgo" ? item.Text : engine === "google" ? item.snippet : item.description;
  let url: URL;
  try {
    url = address(engine === "duckduckgo" ? item.FirstURL : engine === "google" ? item.link : item.url);
  } catch {
    return [];
  }
  const title = snippet(label, 500);
  return title ? [{ title, url: url.href, snippet: snippet(description), type }] : [];
}

function number(value: unknown, fallback: number, limit: number): number {
  const selected = value ?? fallback;
  if (typeof selected !== "number" || !Number.isSafeInteger(selected) || selected < 1 || selected > limit) {
    throw new Error("La página o cantidad de resultados no es válida.");
  }
  return selected;
}

async function body(response: Response, limit: number, signal: AbortSignal) {
  const reader = response.body?.getReader();
  if (!reader) return { text: "", truncated: false };
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let remaining = limit;
  let truncated = false;
  try {
    while (true) {
      signal.throwIfAborted();
      const next = await reader.read();
      if (next.done) break;
      const bytes = next.value.subarray(0, remaining);
      chunks.push(decoder.decode(bytes, { stream: true }));
      remaining -= bytes.byteLength;
      if (bytes.byteLength < next.value.byteLength) {
        truncated = true;
        break;
      }
    }
    if (!truncated) chunks.push(decoder.decode());
    return { text: chunks.join(""), truncated };
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function search(args: JsonObject, context: ToolContext, braveKey?: string): Promise<ToolResult> {
  if (typeof args.query !== "string" || !args.query.trim() || args.query.length > 600) throw new Error("Consulta no válida.");
  const engine = args.engine ?? (braveKey ? "brave" : "duckduckgo");
  if (engine !== "google" && engine !== "duckduckgo" && engine !== "brave") throw new Error("Motor de búsqueda no válido.");
  const type = args.type ?? "web";
  if (type !== "web" && type !== "news" && type !== "images" && type !== "videos") throw new Error("Tipo de búsqueda no válido.");
  const count = number(args.count, 5, engine === "google" ? 10 : 20);
  const page = number(args.page, 1, engine === "duckduckgo" ? Math.floor(Number.MAX_SAFE_INTEGER / count)
    : engine === "google" ? Math.floor(100 / count) : type === "images" ? Math.floor(200 / count) : 10);
  const query = args.query.trim();
  const signal = AbortSignal.any([context.signal, AbortSignal.timeout(15_000)]);
  let url: URL;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (engine === "google") {
    const key = process.env.GOOGLE_SEARCH_API_KEY;
    const cx = process.env.GOOGLE_SEARCH_ENGINE_ID;
    if (!key || !cx) throw new Error("Configura GOOGLE_SEARCH_API_KEY y GOOGLE_SEARCH_ENGINE_ID.");
    if (type !== "web" && type !== "images") throw new Error("Google Custom Search admite páginas web e imágenes.");
    url = new URL("https://www.googleapis.com/customsearch/v1");
    url.search = new URLSearchParams({ q: query, key, cx, num: String(count), start: String((page - 1) * count + 1) }).toString();
    if (type === "images") url.searchParams.set("searchType", "image");
  } else if (engine === "brave") {
    if (!braveKey) throw new Error("Configura BRAVE_SEARCH_API_KEY.");
    const size = type === "images" ? count * page : count;
    url = new URL("https://api.search.brave.com/res/v1/" + type + "/search");
    url.search = new URLSearchParams({ q: query, count: String(size) }).toString();
    if (type !== "images") url.searchParams.set("offset", String(page - 1));
    headers["X-Subscription-Token"] = braveKey;
  } else {
    if (type !== "web") throw new Error("DuckDuckGo Instant Answers solo devuelve resultados web.");
    url = new URL("https://api.duckduckgo.com/");
    url.search = new URLSearchParams({ q: query, format: "json", no_html: "1", skip_disambig: "1" }).toString();
  }

  const provider = providers[engine];
  let response: Response;
  try {
    response = await fetch(url, { headers, signal, redirect: "error" });
  } catch {
    signal.throwIfAborted();
    throw new Error("No se pudo consultar " + provider + ".");
  }
  if (!response.ok) {
    await response.body?.cancel();
    return { ok: false, output: { provider, status: response.status } };
  }
  const payload = await body(response, 2_000_000, signal);
  if (payload.truncated) throw new Error("La respuesta de búsqueda excede el tamaño analizable.");
  const data = object(JSON.parse(payload.text));
  const localPagination = engine === "duckduckgo" || (engine === "brave" && type === "images");
  const start = localPagination ? (page - 1) * count : 0;
  const entries = engine === "google" ? array(data.items)
    : engine === "brave" ? array(type === "web" ? object(data.web).results : data.results)
      : [...array(data.Results), ...array(data.RelatedTopics).flatMap((entry) => {
        const topics = object(entry).Topics;
        return Array.isArray(topics) ? topics : [entry];
      })];
  const results = entries.slice(start, start + count).flatMap((entry) => result(entry, engine, type));
  const more = engine === "brave" && type === "web" ? object(data.query).more_results_available : undefined;
  return { ok: true, output: { provider, query, page, count: results.length, results,
    ...(typeof more === "boolean" ? { moreAvailable: more } : {}) } };
}

async function scrape(args: JsonObject, context: ToolContext): Promise<ToolResult> {
  let url = address(args.url);
  const signal = AbortSignal.any([context.signal, AbortSignal.timeout(15_000)]);
  for (let hop = 0; hop <= 5; hop++) {
    const response = await fetch(url, { headers: { Accept: "text/html" }, signal, redirect: "manual" });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const target = response.headers.get("location");
      await response.body?.cancel();
      if (!target) return { ok: false, output: { error: "Redirección sin destino." } };
      url = address(new URL(target, url).href);
      continue;
    }
    if (!response.ok || !response.headers.get("content-type")?.toLowerCase().includes("text/html")) {
      await response.body?.cancel();
      return { ok: false, output: { status: response.status, error: "La URL no devolvió una página HTML utilizable." } };
    }
    const { text, truncated } = await body(response, 1_048_576, signal);
    const title = snippet(text.match(/<title\b[^>]*>([^<]+)<\/title>/iu)?.[1], 500).trim();
    const content = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/giu, " ")
      .replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim();
    return { ok: true, output: { url: url.href, title, content: content.slice(0, 10_000),
      content_length: Math.min(content.length, 10_000), truncated: truncated || content.length > 10_000 } };
  }
  return { ok: false, output: { error: "Se excedió el límite de redirecciones." } };
}

export function webResearchTools(apiKey = process.env.BRAVE_SEARCH_API_KEY): Tool[] {
  const cache = new Map<string, { loaded: number; value: ToolResult }>();
  return [
    {
      name: "web_search", effect: "network", description: "Busca fuentes con Brave Search, Google Custom Search o DuckDuckGo Instant Answers.",
      schema: { type: "object", required: ["query"], additionalProperties: false, properties: {
        query: { type: "string", minLength: 1, maxLength: 600 },
        count: { type: "integer", minimum: 1, maximum: 20 },
        engine: { type: "string", enum: ["google", "duckduckgo", "brave"] },
        type: { type: "string", enum: ["web", "news", "images", "videos"] },
        page: { type: "integer", minimum: 1 },
      } },
      async run(args, context) {
        context.signal.throwIfAborted();
        const key = JSON.stringify([args.engine, args.type, args.query, args.page, args.count]);
        const cached = cache.get(key);
        if (cached && Date.now() - cached.loaded < 60 * 60_000) return cached.value;
        const value = await search(args, context, apiKey);
        if (value.ok) {
          cache.set(key, { loaded: Date.now(), value });
          if (cache.size > 64) cache.delete(cache.keys().next().value!);
        }
        return value;
      },
    },
    {
      name: "web_scrape", effect: "network", description: "Obtiene el contenido textual de una página web HTML.",
      schema: { type: "object", required: ["url"], additionalProperties: false, properties: {
        url: { type: "string", maxLength: 2048 },
      } },
      run: scrape,
    },
  ];
}
