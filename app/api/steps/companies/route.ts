import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { ensureProject, startRun, finishRun, failRun } from "@/lib/pipeline";
import { searchCompanies } from "@/lib/leads";
import { scrapePage } from "@/lib/scraper";

/**
 * PASO 4 - Encontrar clientes potenciales.
 * Body: { campaignId?: string } -> si no se indica, procesa todas las campañas.
 * Con cabecera X-Background: 1 se procesa UNA campaña por llamada (para Vercel
 * con timeout bajo); el cliente itera llamando varias veces.
 */
export async function POST(req: Request) {
  let runId: string | null = null;
  try {
    const body = (await req.json().catch(() => ({}))) as { campaignId?: string };
    const projectId = await ensureProject();
    const sb = getSupabase();
    runId = await startRun(projectId, "companies");

    const { data: project } = await sb.from("projects").select("*").eq("id", projectId).single();
    const profile = project?.company_profile as { whatTheySell?: string } | null;
    if (!profile?.whatTheySell) {
      throw new Error("Primero completa el paso 1 (Investiga tu empresa).");
    }

    let query = sb.from("campaigns").select("*").eq("project_id", projectId);
    if (body.campaignId) query = query.eq("id", body.campaignId);
    const { data: campaigns } = await query;
    if (!campaigns?.length) throw new Error("No hay campañas. Completa el paso 3.");

    let total = 0;
    const errors: string[] = [];
    for (const campaign of campaigns) {
      try {
        const niche = `${campaign.name} ${campaign.description}`.slice(0, 150);
        const { leads, source } = await searchCompanies(niche, campaign.location_query, 25);
        for (const lead of leads) {
          // Upsert por (campaign_id, website): reintentar no duplica.
          let companyId: string;
          if (lead.website) {
            const { data: existing } = await sb
              .from("companies")
              .select("id")
              .eq("campaign_id", campaign.id)
              .eq("website", lead.website)
              .maybeSingle();
            if (existing) {
              companyId = existing.id as string;
            } else {
              const { data: created, error } = await sb
                .from("companies")
                .insert({
                  campaign_id: campaign.id,
                  name: lead.name,
                  website: lead.website,
                  phone: lead.phone ?? null,
                  address: lead.address ?? null,
                  source,
                  raw: lead.raw,
                })
                .select("id")
                .single();
              if (error) continue;
              companyId = created.id as string;
            }

            // Scrapeo ligero para teléfono/email público si la web lo permite.
            try {
              const page = await scrapePage(lead.website);
              if (page) {
                const phoneMatch = page.text.match(/(\+?\d[\d\s().-]{7,}\d)/);
                const updates: Record<string, string> = {};
                if (!lead.phone && phoneMatch) updates.phone = phoneMatch[0].trim();
                if (Object.keys(updates).length) {
                  await sb.from("companies").update(updates).eq("id", companyId);
                }
              }
            } catch {
              // El scrapeo es best-effort.
            }
            total++;
          }
        }
      } catch (err) {
        errors.push(`${campaign.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (errors.length === campaigns.length) {
      throw new Error(errors.join(" | "));
    }

    await finishRun(runId, { total, errors });
    return NextResponse.json({ ok: true, total, errors });
  } catch (err) {
    if (runId) await failRun(runId, err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
