import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { ensureProject, startRun, finishRun, failRun } from "@/lib/pipeline";
import { generateJson } from "@/lib/llm";
import { searchWeb } from "@/lib/search";

const CampaignsSchema = z.object({
  campaigns: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      target_role: z.string(),
      location_query: z.string(),
      company_size: z.string(),
      fit_score: z.number().min(0).max(100),
      fit_justification: z.string(),
    })
  ).min(3).max(5),
});

/** PASO 3 - Definir campañas: 3-5 segmentos ICP generados con el LLM. */
export async function POST() {
  let runId: string | null = null;
  try {
    const projectId = await ensureProject();
    const sb = getSupabase();
    runId = await startRun(projectId, "campaigns");

    const { data: project } = await sb.from("projects").select("*").eq("id", projectId).single();
    const profile = project?.company_profile as
      | { whatTheySell?: string; valueProposition?: string; language?: string }
      | null;
    if (!profile?.whatTheySell) {
      throw new Error("Primero completa el paso 1 (Investiga tu empresa).");
    }

    const { data: competitors } = await sb
      .from("competitors")
      .select("name, differentiation")
      .eq("project_id", projectId);

    const trends = await searchWeb(
      `mercado clientes potenciales para: ${profile.whatTheySell.slice(0, 150)}`,
      5
    );

    const parsed = await generateJson(CampaignsSchema, [
      {
        role: "system",
        content:
          "Eres un estratega de ventas B2B. Define entre 3 y 5 campañas de prospección (segmentos ICP) " +
          "para la empresa del usuario. Devuelve SOLO JSON: " +
          '{ "campaigns": [{ "name", "description", "target_role", "location_query", ' +
          '"company_size", "fit_score" (0-100), "fit_justification" }] }. ' +
          "location_query debe ser geocodificable, ej: 'Madrid, España'. " +
          `Responde en ${profile.language === "en" ? "inglés" : "español"}.`,
      },
      {
        role: "user",
        content:
          `Empresa: ${profile.whatTheySell}\nPropuesta de valor: ${profile.valueProposition ?? ""}\n\n` +
          `Competidores y diferenciación:\n${(competitors ?? []).map((c) => `- ${c.name}: ${c.differentiation}`).join("\n")}\n\n` +
          `Contexto de mercado:\n${trends.map((t) => `- ${t.title}: ${t.content.slice(0, 200)}`).join("\n")}`,
      },
    ]);

    await sb.from("campaigns").delete().eq("project_id", projectId);
    await sb.from("campaigns").insert(
      parsed.campaigns.map((c) => ({ project_id: projectId, ...c }))
    );

    await finishRun(runId, { count: parsed.campaigns.length });
    return NextResponse.json({ ok: true, campaigns: parsed.campaigns });
  } catch (err) {
    if (runId) await failRun(runId, err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
