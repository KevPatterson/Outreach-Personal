import dns from "dns/promises";

/**
 * Deducción de emails por patrones comunes + validación de registros MX.
 * NUNCA verificamos por SMTP (es invasivo y puede bloquear tu IP/dominio).
 */

const PATTERNS: ((name: string, domain: string) => string)[] = [
  (n, d) => `${n.split(" ")[0].toLowerCase()}@${d}`,
  (n, d) => `${n.split(" ").map((p) => p[0]).join("").toLowerCase()}@${d}`,
  (n, d) => `${n.split(" ")[0].toLowerCase()}.${n.split(" ").slice(-1)[0].toLowerCase()}@${d}`,
  (n, d) => `${n.split(" ")[0].toLowerCase()}${n.split(" ").slice(-1)[0].toLowerCase()}@${d}`,
  (n, d) => `${n.split(" ")[0].toLowerCase()}_${n.split(" ").slice(-1)[0].toLowerCase()}@${d}`,
];

const removeDiacritics = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Normaliza un nombre completo (quita acentos, caracteres raros). */
function normalizeName(fullName: string): string {
  return removeDiacritics(fullName)
    .replace(/[^a-zA-Z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Genera candidatos de email por patrones comunes. */
export function inferEmailCandidates(fullName: string, domain: string): string[] {
  const name = normalizeName(fullName);
  if (!name || !domain) return [];
  return [...new Set(PATTERNS.map((fn) => fn(name, domain.toLowerCase())))];
}

/** Comprueba si el dominio tiene registros MX (apto para recibir correo). */
export async function hasMxRecords(email: string): Promise<boolean> {
  const domain = email.split("@")[1];
  if (!domain) return false;
  try {
    const records = await dns.resolveMx(domain);
    return records.length > 0;
  } catch {
    return false;
  }
}

/** Extrae emails ya publicados en un texto. */
export function extractPublicEmails(text: string): string[] {
  const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
  return [...new Set(matches.map((m) => m.toLowerCase()))].filter((e) => !e.endsWith(".png") && !e.endsWith(".jpg"));
}
