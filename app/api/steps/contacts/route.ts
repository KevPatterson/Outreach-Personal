import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { ensureProject, startRun, finishRun, failRun } from "@/lib/pipeline";
import { scrapePage } from "@/lib/scraper";
import { generateJson } from "@/lib/llm";
import {
  extractPublicEmails,
  inferEmailCandidates,
  hasMxRecords,
} from "@/lib/email-infer";
import { domainOf } from "@/lib/utils";

const ContactsSchema = z.object({
  contacts: z.array(
    z.object({
      full_name: z.string(),
      role: z.string(),
      email: z.string().email().optional(),
    })
  ).max(10),
});

const TEAM_PATHS = ["/about", "/nosotros", "/equipo", "/team", "/contact", "/contacto"];

/**
 * PASO 5 - Encontrar decisores: scrapea páginas de equipo/contacto,
 * extrae nombres y cargos con el LLM e infiere emails (solo si el dominio
 * tiene registros MX). Cada email se marca como "found" o "inferred".
 */
export async function POST(req: Request) {
  let runId: string | null = null;
  try {
    const body = (await req.json().catch(() => ({}))) as { campaignId?: string; batch?: number };
    const projectId = await ensureProject();
    const sb = getSupabase();
    runId = await startRun(projectId, "contacts");

    let q = sb
      .from("companies")
      .select("id, campaign_id, name, website")
      .not("website", "is", null);
    if (body.campaignId) q = q.eq("campaign_id", body.campaignId);
    const { data: companies } = await q.limit(body.batch ?? 10);
    if (!companies?.length) {
      throw new Error("No hay empresas con web. Completa el paso 4.");
    }

    let found = 0;
    for (const company of companies) {
      try {
        // 1) Intentamos páginas típicas de equipo/contacto.
        let pageText = "";
        let pageUrl = "";
        const base = company.website as string;
        for (const path of TEAM_PATHS) {
          try {
            const url = new URL(path, base).toString();
            const page = await scrapePage(url);
            if (page && page.text.length > 100) {
              pageText = page.text;
              pageUrl = page.url;
              break;
            }
          } catch {
            continue;
          }
        }
        // Si no hay página de equipo, usamos la home.
        if (!pageText) {
          const home = await scrapePage(base);
          if (home) {
            pageText = home.text;
            pageUrl = home.url;
          }
        }
        if (!pageText) continue;

        // 2) Emails ya públicos en la página.
        const publicEmails = extractPublicEmails(pageText);

        // 3) Nombres y cargos con el LLM.
        const parsed = await generateJson(ContactsSchema, [
          {
            role: "system",
            content:
              "Extrae las personas del equipo (nombre y cargo) que mejor encajen como contacto " +
              "comercial o decisor. Devuelve SOLO JSON: " +
              '{ "contacts": [{ "full_name", "role", "email?" }] } (máx. 10). ' +
              "Incluye email solo si aparece literalmente en el texto.",
          },
          { role: "user", content: `URL: ${pageUrl}\n\n${pageText.slice(0, 6000)}` },
        ]);

        const domain = domainOf(base);
        for (const person of parsed.contacts) {
          let email = person.email?.toLowerCase();
          let origin: "found" | "inferred" | null = email ? "found" : null;
          let mx = true;

          if (!email) {
            // 4) Inferencia por patrón + validación MX (nunca SMTP).
            const candidates = inferEmailCandidates(person.full_name, domain);
            for (const candidate of candidates) {
              if (await hasMxRecords(candidate)) {
                email = candidate;
                origin = "inferred";
                break;
              }
              mx = false;
            }
            if (!email) {
              // Guardamos el contacto sin email para no repetir trabajo.
              await sb.from("contacts").upsert(
                { company_id: company.id, full_name: person.full_name, role: person.role },
                { onConflict: "company_id,email", ignoreDuplicates: true }
              );
              continue;
            }
          } else {
            mx = await hasMxRecords(email);
          }

          const { error } = await sb.from("contacts").upsert(
            {
              company_id: company.id,
              full_name: person.full_name,
              role: person.role,
              email,
              email_origin: origin,
              email_valid: mx,
            },
            { onConflict: "company_id,email", ignoreDuplicates: true }
          );
          if (!error) found++;
        }
      } catch {
        continue; // empresa individual fallida: seguimos con la siguiente
      }
    }

    await finishRun(runId, { contacts: found });
    return NextResponse.json({ ok: true, contacts: found });
  } catch (err) {
    if (runId) await failRun(runId, err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
