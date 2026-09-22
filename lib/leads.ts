/**
 * Fuentes de leads:
 * - Por defecto: OpenStreetMap (Overpass + Nominatim), 100% gratis.
 * - Opcional: Google Places si existe GOOGLE_PLACES_API_KEY.
 */

export interface LeadResult {
  name: string;
  website?: string;
  phone?: string;
  address?: string;
  raw: Record<string, unknown>;
}

const TIMEOUT_MS = 10000;

/** Geocodifica "ciudad, país" a lat/lon con Nominatim. */
export async function geocode(query: string): Promise<{ lat: number; lon: number } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "OutreachPersonal/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Nominatim error ${res.status}`);
  const data = (await res.json()) as { lat?: string; lon?: string }[];
  if (!data.length) return null;
  return { lat: parseFloat(data[0].lat!), lon: parseFloat(data[0].lon!) };
}

/** Busca negocios/empresas por nicho + ciudad usando Overpass. */
export async function searchCompaniesOverpass(
  niche: string,
  location: string,
  limit = 25
): Promise<LeadResult[]> {
  const center = await geocode(location);
  if (!center) {
    throw new Error(`No se pudo geolocalizar "${location}". Prueba con "Ciudad, País".`);
  }
  // Mapeo heurístico del nicho a etiquetas OSM frecuentes.
  const nicheLower = niche.toLowerCase();
  const tagSets: string[][] = [
    ['"office"="company"'],
    ['"office"="yes"'],
    ['"craft"="yes"'],
    ['"shop"="yes"'],
    ['"amenity"="yes"'],
  ];
  for (const tag of ['"office"', '"craft"', '"shop"', '"amenity"', '"tourism"']) {
    if (nicheLower.includes(tag.replace(/"/g, ""))) tagSets.unshift([tag]);
  }
  const filters = tagSets
    .map((tags) => `nwr[${tags.join("][")}](around:15000,${center.lat},${center.lon});`)
    .join("\n  ");

  const query = `[out:json][timeout:25];(\n  ${filters}\n);out center ${limit};`;
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `data=${encodeURIComponent(query)}`,
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`Overpass error ${res.status}`);
  const data = (await res.json()) as {
    elements?: {
      tags?: Record<string, string>;
      lat?: number;
      lon?: number;
      center?: { lat: number; lon: number };
    }[];
  };

  const seen = new Set<string>();
  const leads: LeadResult[] = [];
  for (const el of data.elements ?? []) {
    const t = el.tags ?? {};
    const name = t.name ?? t["name:es"] ?? t.brand;
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const lat = el.lat ?? el.center?.lat ?? center.lat;
    const lon = el.lon ?? el.center?.lon ?? center.lon;
    leads.push({
      name,
      website: t.website ?? t["contact:website"] ?? t.url,
      phone: t.phone ?? t["contact:phone"],
      address:
        [t["addr:street"], t["addr:housenumber"], t["addr:city"]].filter(Boolean).join(" ") ||
        `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      raw: t,
    });
    if (leads.length >= limit) break;
  }
  return leads;
}

/** Búsqueda con Google Places (opcional). */
export async function searchCompaniesGoogle(
  niche: string,
  location: string,
  limit = 25
): Promise<LeadResult[]> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) throw new Error("Falta GOOGLE_PLACES_API_KEY.");
  const textRes = await fetch(
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "places.displayName,places.websiteUri,places.nationalPhoneNumber,places.formattedAddress",
      },
      body: JSON.stringify({
        textQuery: `${niche} en ${location}`,
        pageSize: limit,
        languageCode: "es",
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  );
  if (!textRes.ok) {
    throw new Error(`Google Places error ${textRes.status}: ${(await textRes.text()).slice(0, 200)}`);
  }
  const data = (await textRes.json()) as {
    places?: {
      displayName?: { text?: string };
      websiteUri?: string;
      nationalPhoneNumber?: string;
      formattedAddress?: string;
    }[];
  };
  return (data.places ?? []).map((p) => ({
    name: p.displayName?.text ?? "Sin nombre",
    website: p.websiteUri,
    phone: p.nationalPhoneNumber,
    address: p.formattedAddress,
    raw: p,
  }));
}

/** Punto de entrada: usa Google si hay API key, si no OpenStreetMap. */
export async function searchCompanies(
  niche: string,
  location: string,
  limit = 25
): Promise<{ leads: LeadResult[]; source: "google" | "openstreetmap" }> {
  if (process.env.GOOGLE_PLACES_API_KEY) {
    return { leads: await searchCompaniesGoogle(niche, location, limit), source: "google" };
  }
  return { leads: await searchCompaniesOverpass(niche, location, limit), source: "openstreetmap" };
}
