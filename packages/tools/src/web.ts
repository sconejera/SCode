import type { Tool, ToolResult } from "../../core/src/contracts.ts";

export function webResearchTools(apiKey = process.env.BRAVE_SEARCH_API_KEY): Tool[] {
  return [{
    name: "web_search", effect: "network",
    description: "Busca fuentes web con Brave Search. Requiere una clave configurada por el propietario.",
    schema: {
      type: "object", required: ["query"], additionalProperties: false,
      properties: { query: { type: "string", minLength: 1, maxLength: 600 }, count: { type: "integer", minimum: 1, maximum: 10 } },
    },
    async run(args, context): Promise<ToolResult> {
      if (!apiKey) return { ok: false, output: { error: "Configura BRAVE_SEARCH_API_KEY para usar la búsqueda web." } };
      if (typeof args.query !== "string" || !args.query.trim() || args.query.length > 600) throw new Error("Consulta no válida.");
      const count = args.count ?? 5;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 10) throw new Error("Límite de búsqueda no válido.");
      const url = new URL("https://api.search.brave.com/res/v1/web/search");
      url.searchParams.set("q", args.query);
      url.searchParams.set("count", String(count));
      url.searchParams.set("result_filter", "web");
      const response = await fetch(url, {
        redirect: "error", headers: { "X-Subscription-Token": apiKey, Accept: "application/json" },
        signal: AbortSignal.any([context.signal, AbortSignal.timeout(15_000)]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return { ok: false, output: { provider: "Brave Search", status: response.status } };
      }
      const body = await response.json() as { web?: { results?: Array<{ title?: unknown; url?: unknown; description?: unknown }> } };
      const matches = Array.isArray(body.web?.results) ? body.web.results.slice(0, count).flatMap((entry) => {
        if (!entry || typeof entry.title !== "string" || typeof entry.url !== "string") return [];
        let link: URL;
        try { link = new URL(entry.url); } catch { return []; }
        if (!["https:", "http:"].includes(link.protocol) || link.username || link.password) return [];
        return [{
          title: entry.title.slice(0, 500),
          url: link.href,
          description: typeof entry.description === "string" ? entry.description.replace(/<[^>]+>/gu, "").slice(0, 800) : "",
        }];
      }) : [];
      return { ok: true, output: { provider: "Brave Search", results: matches } };
    },
  }];
}
