import type { Tool, ToolResult, ToolContext } from "../../core/src/contracts";
import { ServiceLocator } from "../../core/src/ServiceLocator";
import type { PermissionRequest } from "../../core/src/types";

// Cache for storing search results to avoid repeated searches
interface SearchResult {
  title: string;
  url: string;
  description: string;
  snippet: string;
  type: string;
}

interface CachedResult {
  timestamp: number;
  results: SearchResult[];
}

// Simple in-memory cache with 1 hour TTL
const searchCache = new Map<string, CachedResult>();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour in milliseconds

// Rate limiting - simple implementation
const rateLimits = new Map<string, number[]>(); // IP -> timestamps
const MAX_REQUESTS_PER_MINUTE = 30;

// Content types for filtering
type ContentType = 'web' | 'news' | 'images' | 'videos';

// Search engine configurations
interface SearchEngineConfig {
  name: string;
  baseUrl: string;
  apiKeyEnvVar?: string;
  apiKey?: string;
  defaultParams?: Record<string, string>;
}

const engines: Record<string, SearchEngineConfig> = {
  google: {
    name: "Google",
    baseUrl: "https://www.googleapis.com/customsearch/v1",
    apiKeyEnvVar: "GOOGLE_SEARCH_API_KEY",
    defaultParams: {
      cx: process.env.GOOGLE_SEARCH_ENGINE_ID || ""
    }
  },
  duckduckgo: {
    name: "DuckDuckGo",
    baseUrl: "https://api.duckduckgo.com/",
    defaultParams: {
      format: "json",
      no_html: "1",
      skip_disambig: "1"
    }
  },
  brave: {
    name: "Brave",
    baseUrl: "https://api.search.brave.com/res/v1/web/search",
    apiKeyEnvVar: "BRAVE_SEARCH_API_KEY"
  }
};

// Check if we should allow the request based on rate limiting
function isRateLimited(): boolean {
  const now = Date.now();
  const key = "global"; // In a real implementation, this would be the client IP
  
  if (!rateLimits.has(key)) {
    rateLimits.set(key, []);
  }
  
  const timestamps = rateLimits.get(key)!;
  const recentRequests = timestamps.filter(time => now - time < 60000); // Last minute
  
  if (recentRequests.length >= MAX_REQUESTS_PER_MINUTE) {
    return true;
  }
  
  // Add current request
  recentRequests.push(now);
  rateLimits.set(key, recentRequests);
  
  // Clean up old timestamps periodically
  if (timestamps.length > 100) {
    rateLimits.set(key, timestamps.slice(-50));
  }
  
  return false;
}

// Get cached results if available and not expired
function getCachedResults(query: string, engine: string): SearchResult[] | null {
  const key = `${engine}:${query}`;
  const cached = searchCache.get(key);
  
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.results;
  }
  
  // Remove expired cache entry
  if (cached) {
    searchCache.delete(key);
  }
  
  return null;
}

// Cache results
function cacheResults(query: string, engine: string, results: SearchResult[]): void {
  const key = `${engine}:${query}`;
  searchCache.set(key, {
    timestamp: Date.now(),
    results
  });
}

// Extract snippet from description
function extractSnippet(description: string, maxLength: number = 200): string {
  if (!description) return "";
  
  // Remove HTML tags if any
  const cleanText = description.replace(/<[^>]+>/g, "");
  
  // Truncate to maxLength
  if (cleanText.length <= maxLength) {
    return cleanText;
  }
  
  // Find a good breaking point (word boundary)
  let endIndex = maxLength;
  while (endIndex > 0 && cleanText[endIndex] !== ' ') {
    endIndex--;
  }
  
  if (endIndex === 0) {
    endIndex = maxLength; // If no space found, just cut at maxLength
  }
  
  return cleanText.substring(0, endIndex) + "...";
}

// Validate URL
function isValidUrl(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

// Google Search Implementation
async function googleSearch(query: string, count: number, contentType: ContentType, signal: AbortSignal): Promise<SearchResult[]> {
  const engine = engines.google;
  const apiKey = engine.apiKey || process.env[engine.apiKeyEnvVar || ""] || "";
  
  if (!apiKey) {
    throw new Error("Google Search API key not configured");
  }
  
  if (!engine.defaultParams?.cx) {
    throw new Error("Google Search Engine ID not configured");
  }
  
  const cached = getCachedResults(query, "google");
  if (cached) {
    return cached.slice(0, count);
  }
  
  const params = new URLSearchParams({
    key: apiKey,
    q: query,
    cx: engine.defaultParams.cx,
    num: String(Math.min(count, 10)),
    ...contentType !== 'web' ? { searchType: contentType } : {}
  });
  
  const url = `${engine.baseUrl}?${params.toString()}`;
  
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "Accept": "application/json"
    },
    signal
  });
  
  if (!response.ok) {
    throw new Error(`Google Search failed with status ${response.status}`);
  }
  
  const data = await response.json();
  
  // Verificar que data sea un objeto
  if (!data || typeof data !== 'object') {
    return [];
  }

  if (!data.items || !Array.isArray(data.items)) {
    return [];
  }
  
  const results: SearchResult[] = data.items.map((item: any) => ({
    title: typeof item.title === "string" ? item.title.slice(0, 500) : "",
    url: typeof item.link === "string" ? item.link : "",
    description: typeof item.snippet === "string" ? item.snippet : "",
    snippet: typeof item.snippet === "string" ? extractSnippet(item.snippet) : "",
    type: contentType
  })).filter(item => item.title && item.url && isValidUrl(item.url));
  
  cacheResults(query, "google", results);
  return results.slice(0, count);
}

// DuckDuckGo Search Implementation
async function duckduckgoSearch(query: string, count: number, contentType: ContentType, signal: AbortSignal): Promise<SearchResult[]> {
  const engine = engines.duckduckgo;
  
  const cached = getCachedResults(query, "duckduckgo");
  if (cached) {
    return cached.slice(0, count);
  }
  
  const params = new URLSearchParams({
    q: query,
    ...engine.defaultParams
  });
  
  const url = `${engine.baseUrl}?${params.toString()}`;
  
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "Accept": "application/json",
      "User-Agent": "SCode Web Search Tool"
    },
    signal
  });
  
  if (!response.ok) {
    throw new Error(`DuckDuckGo Search failed with status ${response.status}`);
  }
  
  const data = await response.json();
  
  // Verificar que data sea un objeto
  if (!data || typeof data !== 'object') {
    return [];
  }

  let results: SearchResult[] = [];
  
  if (data.RelatedTopics && Array.isArray(data.RelatedTopics)) {
    results = data.RelatedTopics.slice(0, count).map((item: any) => ({
      title: typeof item.Text === "string" ? item.Text.slice(0, 500) : "",
      url: typeof item.FirstURL === "string" ? item.FirstURL : "",
      description: typeof item.Text === "string" ? item.Text : "",
      snippet: typeof item.Text === "string" ? extractSnippet(item.Text) : "",
      type: "web"
    })).filter(item => item.title && item.url && isValidUrl(item.url));
  }
  
  cacheResults(query, "duckduckgo", results);
  return results.slice(0, count);
}

// Brave Search Implementation
async function braveSearch(query: string, count: number, contentType: ContentType, signal: AbortSignal): Promise<SearchResult[]> {
  const engine = engines.brave;
  const apiKey = engine.apiKey || process.env[engine.apiKeyEnvVar || ""] || "";
  
  if (!apiKey) {
    throw new Error("Brave Search API key not configured");
  }
  
  const cached = getCachedResults(query, "brave");
  if (cached) {
    return cached.slice(0, count);
  }
  
  const params = new URLSearchParams({
    q: query,
    count: String(Math.min(count, 20)),
    result_filter: contentType === "web" ? "web" : contentType
  });
  
  const url = `${engine.baseUrl}?${params.toString()}`;
  
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "X-Subscription-Token": apiKey,
      "Accept": "application/json"
    },
    signal
  });
  
  if (!response.ok) {
    throw new Error(`Brave Search failed with status ${response.status}`);
  }
  
  const data = await response.json();
  
  // Verificar que data sea un objeto
  if (!data || typeof data !== 'object') {
    return [];
  }

  let results: SearchResult[] = [];
  
  const webData = data as { web?: { results?: unknown[] } };
  if (webData.web?.results && Array.isArray(webData.web.results)) {
    results = webData.web.results.slice(0, count).map((item: any) => ({
      title: typeof item.title === "string" ? item.title.slice(0, 500) : "",
      url: typeof item.url === "string" ? item.url : "",
      description: typeof item.description === "string" ? item.description.replace(/<[^>]+>/g, "") : "",
      snippet: typeof item.description === "string" ? extractSnippet(item.description.replace(/<[^>]+>/g, "")) : "",
      type: "web"
    })).filter(item => item.title && item.url && isValidUrl(item.url));
  }
  
  cacheResults(query, "brave", results);
  return results.slice(0, count);
}

// Main search function that selects the appropriate engine
async function performSearch(
  query: string, 
  count: number, 
  engine: string, 
  contentType: ContentType, 
  signal: AbortSignal
): Promise<SearchResult[]> {
  // Check rate limiting
  if (isRateLimited()) {
    throw new Error("Rate limit exceeded. Please try again later.");
  }
  
  switch (engine.toLowerCase()) {
    case "google":
      return googleSearch(query, count, contentType, signal);
    case "duckduckgo":
      return duckduckgoSearch(query, count, contentType, signal);
    case "brave":
      return braveSearch(query, count, contentType, signal);
    default:
      // Fall back to Brave if available, otherwise DuckDuckGo
      if (process.env.BRAVE_SEARCH_API_KEY) {
        return braveSearch(query, count, contentType, signal);
      }
      return duckduckgoSearch(query, count, contentType, signal);
  }
}

// Web search tool implementation
export function webResearchTools(): Tool[] {
  return [
    {
      name: "web_search",
      effect: "network",
      description: "Busca fuentes web con múltiples motores (Google, DuckDuckGo, Brave). Permite filtrar por tipo de contenido y paginar resultados.",
      schema: {
        type: "object",
        required: ["query"],
        additionalProperties: false,
        properties: {
          query: { type: "string", minLength: 1, maxLength: 600 },
          count: { type: "integer", minimum: 1, maximum: 20, default: 5 },
          engine: { enum: ["google", "duckduckgo", "brave"] },
          type: { enum: ["web", "news", "images", "videos"], default: "web" },
          page: { type: "integer", minimum: 1, default: 1 }
        }
      },
      async run(args, context: ToolContext): Promise<ToolResult> {
        try {
          // Validate inputs
          if (typeof args.query !== "string" || !args.query.trim() || args.query.length > 600) {
            throw new Error("Consulta no válida.");
          }
          
          // Check permissions for web search using shared PermissionManager
          if (!hasPermission) {
            throw new Error("Permiso denegado para realizar búsqueda web.");
          }
          
          const query = args.query.trim();
          const count = typeof args.count === "number" ? Math.min(Math.max(1, args.count), 20) : 5;
          const engine = typeof args.engine === "string" ? args.engine : "brave";
          const contentType = typeof args.type === "string" && ["web", "news", "images", "videos"].includes(args.type) 
            ? args.type as ContentType 
            : "web";
          const page = typeof args.page === "number" ? Math.max(1, args.page) : 1;
          
          // Perform the search
          const results = await performSearch(query, count, engine, contentType, context.signal);
          
          // Apply pagination
          const startIndex = (page - 1) * count;
          const paginatedResults = results.slice(startIndex, startIndex + count);
          
          return {
            ok: true,
            output: {
              provider: engines[engine]?.name || "Unknown",
              query,
              count: paginatedResults.length,
              page,
              total_available: results.length,
              results: paginatedResults.map(result => ({
                title: result.title,
                url: result.url,
                snippet: result.snippet,
                type: result.type
              }))
            }
          };
        } catch (error) {
          return {
            ok: false,
            output: {
              error: error instanceof Error ? error.message : "Unknown error occurred during web search"
            }
          };
        }
      }
    },
    {
      name: "web_scrape",
      effect: "network",
      description: "Obtiene el contenido de una página web específica.",
      schema: {
        type: "object",
        required: ["url"],
        additionalProperties: false,
        properties: {
          url: { type: "string", maxLength: 2048 }
        }
      },
      async run(args, context: ToolContext): Promise<ToolResult> {
        try {
          // Validate inputs
          if (typeof args.url !== "string" || !args.url.trim()) {
            throw new Error("URL no válida.");
          }
          
          // Check permissions for web scraping using shared PermissionManager
          if (!hasPermission) {
            throw new Error("Permiso denegado para realizar scraping web.");
          }
          
          const urlString = args.url.trim();
          
          // Validate URL format
          if (!isValidUrl(urlString)) {
            throw new Error("Formato de URL no válido. Debe ser una URL HTTP/HTTPS válida.");
          }
          
          // Check rate limiting
          if (isRateLimited()) {
            throw new Error("Rate limit exceeded. Please try again later.");
          }
          
          const response = await fetch(urlString, {
            method: "GET",
            headers: {
              "User-Agent": "Mozilla/5.0 (compatible; SCode Web Scraper)",
              "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
            },
            signal: context.signal
          });
          
          if (!response.ok) {
            return {
              ok: false,
              output: {
                error: `Failed to fetch URL. Status: ${response.status}`
              }
            };
          }
          
          const contentType = response.headers.get("content-type") || "";
          if (!contentType.includes("text/html")) {
            return {
              ok: false,
              output: {
                error: "URL does not appear to be an HTML page"
              }
            };
          }
          
          const html = await response.text();
          
          // Simple extraction of title and body text
          let title = "";
          const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
          if (titleMatch) {
            title = titleMatch[1].replace(/<[^>]+>/g, "").trim();
          }
          
          // Extract text content (very basic approach)
          let text = html
            .replace(/<script[^>]*>.*?<\/script>/gs, "") // Remove scripts
            .replace(/<style[^>]*>.*?<\/style>/gs, "")   // Remove styles
            .replace(/<[^>]+>/g, " ")                   // Remove all tags
            .replace(/\s+/g, " ")                       // Collapse whitespace
            .trim()
            .substring(0, 10000);                        // Limit length
          
          return {
            ok: true,
            output: {
              url: urlString,
              title: title.slice(0, 500),
              content: text,
              content_length: text.length
            }
          };
        } catch (error) {
          return {
            ok: false,
            output: {
              error: error instanceof Error ? error.message : "Unknown error occurred during web scraping"
            }
          };
        }
      }
    }
  ];
}