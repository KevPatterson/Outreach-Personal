import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { ensureProject, startRun, finishRun, failRun } from "@/lib/pipeline";
import { searchWeb } from "@/lib/search";
import { scrapePage } from "@/lib/scraper";
import { generateJson } from "@/lib/llm";
import { domainOf } from "@/lib/utils";

const CompetitorsSchema = z.object({
  competitors: z.array(
    z.object({
      name: z.string(),
      website: z.string().optional(),
      summary: z.string(),
      differentiation: z.string(),
    })
  ).min(5).max(8),
});

/** PASO 2 - Explorar la competencia: búsqueda web + resumen con LLM. */
export async function POST() {
  let runId: string | null = null;
  try {
    const projectId = await ensureProject();
    const sb = getSupabase();
    runId = await startRun(projectId, "competitors");

    const { data: project } = await sb.from("projects").select("*").eq("id", projectId).single();
    const profile = project?.company_profile as
      | { whatTheySell?: string; valueProposition?: string }
      | null;
    if (!profile?.whatTheySell) {
      throw new Error("Primero completa el paso 1 (Investiga tu empresa).");
    }

    const seedQuery = profile.whatTheySell.slice(0, 200);
    const results = await searchWeb(`empresas competidoras: ${seedQuery}`, 10);

    const candidates = results
      .filter((r) => project.website_url && !r.url.includes(domainOf(project.website_url)))
      .slice(0, 10);

    // Resumimos los 5-8 mejores con el LLM, usando el snippet de búsqueda y su home.
    const enriched = await Promise.all(
      candidates.map(async (r) => {
        let extra = "";
        try {
          const page = await scrapePage(r.url);
          extra = page ? page.text.slice(0, 1500) : "";
        } catch {
          extra = "";
        }
        return { ...r, extra };
      })
    );

    const parsed = await generateJson(CompetitorsSchema, [
      {
        role: "system",
        content:
          "Eres un analista competitivo. A partir de los resultados de búsqueda, elige entre 5 y 8 " +
          "competidores reales y devuelve SOLO JSON: " +
          '{ "competitors": [{ "name", "website?", "summary", "differentiation" }] }. ' +
          "summary = qué hace el competidor (1-2 frases). differentiation = en qué se diferencia " +
          "MEJOR la empresa del usuario frente a ese competidor (1 frase).",
      },
      {
        role: "user",
        content:
          `Empresa del usuario: ${profile.whatTheySell}\n` +
          `Propuesta de valor: ${profile.valueProposition ?? ""}\n\n` +
          "Resultados de búsqueda:\n" +
          enriched
            .map((e) => `- ${e.title} | ${e.url}\n  ${e.content.slice(0, 400)}${e.extra ? `\n  ${e.extra.slice(0, 600)}` : ""}`)
            .join("\n"),
      },
    ]);

    // Sustituimos los competidores anteriores (reintentar no duplica).
    await sb.from("competitors").delete().eq("project_id", projectId);
    await sb.from("competitors").insert(
      parsed.competitors.map((c) => ({ project_id: projectId, ...c }))
    );

    await finishRun(runId, { count: parsed.competitors.length });
    return NextResponse.json({ ok: true, competitors: parsed.competitors });
  } catch (err) {
    if (runId) await failRun(runId, err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
