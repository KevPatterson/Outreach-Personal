import * as cheerio from "cheerio";
import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import robotsParser from "robots-parser";

/**
 * Scraping educado: timeout, User-Agent propio y respeto de robots.txt.
 */

const USER_AGENT = "OutreachPersonalBot/1.0 (+prospeccion B2B personal; contacto: usuario)";
const TIMEOUT_MS = 8000;

const robotsCache = new Map<string, ReturnType<typeof robotsParser>>();

async function getRobots(baseUrl: string) {
  const origin = new URL(baseUrl).origin;
  if (robotsCache.has(origin)) return robotsCache.get(origin)!;
  let robots: ReturnType<typeof robotsParser>;
  try {
    const res = await fetch(`${origin}/robots.txt`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = res.ok ? await res.text() : "";
    robots = robotsParser(origin, text);
  } catch {
    // Sin robots.txt asumimos permitido.
    robots = robotsParser(origin, "");
  }
  robotsCache.set(origin, robots);
  return robots;
}

/** Comprueba robots.txt antes de fetch; devuelve null si el scraping no está permitido. */
export async function fetchAllowed(url: string): Promise<Response | null> {
  const robots = await getRobots(url);
  if (!robots.isDisallowed(url, USER_AGENT)) {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
    return res;
  }
  return null;
}

export interface ScrapedPage {
  url: string;
  title: string;
  text: string; // texto legible principal
  links: string[]; // enlaces internos interesantes
}

/** Descarga una página y extrae su contenido legible. */
export async function scrapePage(url: string): Promise<ScrapedPage | null> {
  const res = await fetchAllowed(url);
  if (!res) return null;
  const html = await res.text();
  const finalUrl = res.url;

  const $ = cheerio.load(html);
  const title = $("title").first().text().trim();
  const links = $("a[href]")
    .map((_, a) => $(a).attr("href") ?? "")
    .get()
    .filter(Boolean);

  let text = "";
  try {
    const dom = new JSDOM(html, { url: finalUrl });
    const article = new Readability(dom.window.document).parse();
    text = article?.textContent?.trim() ?? "";
  } catch {
    text = $("body").text().replace(/\s+/g, " ").trim();
  }
  if (!text) text = $("body").text().replace(/\s+/g, " ").trim();

  return { url: finalUrl, title, text: text.slice(0, 12000), links };
}

/**
 * Scrapea la home y las rutas típicas de "sobre la empresa".
 * Devuelve un único texto concatenado (limitado) para el LLM.
 */
export async function scrapeCompanySite(baseUrl: string): Promise<string> {
  const candidates = ["/", "/about", "/nosotros", "/servicios", "/services", "/precios", "/pricing"];
  const chunks: string[] = [];
  const seen = new Set<string>();

  for (const path of candidates) {
    let url: string;
    try {
      url = new URL(path, baseUrl).toString();
    } catch {
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      const page = await scrapePage(url);
      if (!page) continue; // robots.txt no permitía
      chunks.push(`### ${page.url}\nTítulo: ${page.title}\n${page.text}`);
    } catch {
      continue; // ruta inexistente: se ignora
    }
  }
  return chunks.join("\n\n").slice(0, 20000);
}
