/**
 * Búsqueda web con Tavily (tier gratis).
 * Documentación: https://docs.tavily.com
 */

export interface SearchResult {
  title: string;
  url: string;
  content: string;
}

export async function searchWeb(query: string, maxResults = 8): Promise<SearchResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("Falta TAVILY_API_KEY en las variables de entorno.");
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: maxResults,
      search_depth: "basic",
      include_answer: false,
    }),
  });
  if (!res.ok) {
    throw new Error(`Tavily error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    results?: { title?: string; url?: string; content?: string }[];
  };
  return (data.results ?? [])
    .filter((r) => r.url)
    .map((r) => ({ title: r.title ?? "", url: r.url ?? "", content: r.content ?? "" }));
}
