import { expect, spyOn, test } from "bun:test";
import type { ToolContext } from "../packages/core/src/contracts.ts";
import { webResearchTools } from "../packages/tools/src/web.ts";

const context: ToolContext = {
  root: process.cwd(), sessionId: "web-fixture", signal: new AbortController().signal, checkpoint() {},
};

function mockFetch(handler: (...args: Parameters<typeof fetch>) => Promise<Response>) {
  return spyOn(globalThis, "fetch").mockImplementation(Object.assign(handler, { preconnect: fetch.preconnect }));
}

test("H3-WEB-01: búsqueda Brave conserva tipo y paginación", async () => {
  const request = mockFetch(async (input, init) => {
    const url = new URL(String(input));
    expect(url.pathname).toBe("/res/v1/news/search");
    expect(url.searchParams.get("count")).toBe("2");
    expect(url.searchParams.get("offset")).toBe("1");
    expect(new Headers(init?.headers).get("x-subscription-token")).toBe("token-de-prueba");
    return Response.json({ results: [{ title: "Prueba", url: "https://example.org/nota", description: "<b>Texto</b>" }] });
  });
  try {
    const search = webResearchTools("token-de-prueba").find(({ name }) => name === "web_search")!;
    expect(await search.run({ query: "ejemplo", engine: "brave", type: "news", count: 2, page: 2 }, context)).toMatchObject({
      ok: true, output: { page: 2, results: [{ title: "Prueba", snippet: "Texto", type: "news" }] },
    });
  } finally {
    request.mockRestore();
  }
});

test("H3-WEB-02: lectura HTML valida redirecciones y entrega texto", async () => {
  const request = mockFetch(async (input) => {
    if (new URL(String(input)).pathname === "/inicio") {
      return new Response(null, { status: 302, headers: { Location: "/documento" } });
    }
    return new Response("<title>Prueba</title><script>se ignora</script><p>Contenido</p>", { headers: { "Content-Type": "text/html" } });
  });
  try {
    const scrape = webResearchTools().find(({ name }) => name === "web_scrape")!;
    expect(await scrape.run({ url: "https://example.org/inicio" }, context)).toMatchObject({
      ok: true, output: { url: "https://example.org/documento", title: "Prueba", content: "Prueba Contenido" },
    });
    await expect(scrape.run({ url: "file:///documento" }, context)).rejects.toThrow("HTTP(S)");
    expect(request.mock.calls.length).toBe(2);
  } finally {
    request.mockRestore();
  }
});
