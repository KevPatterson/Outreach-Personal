import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { ensureProject, startRun, finishRun, failRun } from "@/lib/pipeline";
import { scrapePage } from "@/lib/scraper";
import { generateJson } from "@/lib/llm";
import { isSuppressed } from "@/lib/suppression";

const EmailDraftSchema = z.object({
  subject: z.string().max(150),
  body: z.string().min(20).max(2000),
});

/**
 * PASO 6 - Escribir correos: para cada contacto el LLM redacta un correo
 * corto y personalizado usando el perfil (paso 1) y la web del prospecto.
 * Solo se generan borradores (status=draft); el envío requiere aprobación.
 */
export async function POST(req: Request) {
  let runId: string | null = null;
  try {
    const body = (await req.json().catch(() => ({}))) as { campaignId?: string; batch?: number };
    const projectId = await ensureProject();
    const sb = getSupabase();
    runId = await startRun(projectId, "emails");

    const { data: project } = await sb.from("projects").select("*").eq("id", projectId).single();
    const profile = project?.company_profile as
      | { whatTheySell?: string; valueProposition?: string; tone?: string; language?: string }
      | null;
    if (!profile?.whatTheySell) {
      throw new Error("Primero completa el paso 1 (Investiga tu empresa).");
    }

    // Contactos con email válido que aún no tienen borrador.
    const { data: contacts } = await sb
      .from("contacts")
      .select("id, full_name, role, email, companies!inner(id, name, website, campaign_id)")
      .not("email", "is", null)
      .neq("email_valid", false)
      .limit(body.batch ?? 10);
    if (!contacts?.length) {
      throw new Error("No hay contactos con email. Completa el paso 5.");
    }

    let created = 0;
    for (const contact of contacts) {
      const company = contact.companies as unknown as {
        id: string; name: string; website: string | null; campaign_id: string;
      };

      // No generar duplicados ni escribir a suprimidos.
      const { data: existing } = await sb
        .from("emails")
        .select("id")
        .eq("contact_id", contact.id)
        .maybeSingle();
      if (existing) continue;
      if (await isSuppressed(contact.email)) continue;

      // Contexto del prospecto: snippet de su web (best-effort).
      let prospectContext = `Empresa: ${company.name}`;
      if (company.website) {
        try {
          const page = await scrapePage(company.website);
          if (page) {
            prospectContext += `\nWeb: ${page.url}\n${page.text.slice(0, 1200)}`;
          }
        } catch {
          // El scrapeo es opcional; el correo se puede personalizar solo con el nombre.
        }
      }

      const draft = await generateJson(EmailDraftSchema, [
        {
          role: "system",
          content:
            `Eres ${profile.tone || "un comercial B2B"}. Redacta un correo de prospección corto ` +
            "(asunto + cuerpo de 3 a 5 líneas), personalizado para el destinatario. " +
            "Sin emojis, sin exclamaciones exageradas, sin placeholders como [Nombre]. " +
            `Devuelve SOLO JSON: { "subject", "body" }. Idioma: ${profile.language === "en" ? "inglés" : "español"}.`,
        },
        {
          role: "user",
          content:
            `Lo que vendo: ${profile.whatTheySell}\n` +
            `Propuesta de valor: ${profile.valueProposition ?? ""}\n\n` +
            `Destinatario: ${contact.full_name} (${contact.role ?? "sin cargo conocido"})\n` +
            prospectContext,
        },
      ]);

      await sb.from("emails").insert({
        contact_id: contact.id,
        campaign_id: company.campaign_id,
        subject: draft.subject,
        body: draft.body,
        status: "draft",
      });
      created++;
    }

    await finishRun(runId, { drafts: created });
    return NextResponse.json({ ok: true, drafts: created });
  } catch (err) {
    if (runId) await failRun(runId, err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
