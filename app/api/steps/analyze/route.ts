import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { ensureProject, startRun, finishRun, failRun } from "@/lib/pipeline";
import { scrapeCompanySite } from "@/lib/scraper";
import { generateJson } from "@/lib/llm";

const CompanyProfileSchema = z.object({
  whatTheySell: z.string(),
  valueProposition: z.string(),
  currentClients: z.string(),
  tone: z.string(),
  language: z.string(),
});

/** PASO 1 - Investiga tu empresa: scrapea la web y el LLM resume el negocio. */
export async function POST(req: Request) {
  let runId: string | null = null;
  try {
    const { websiteUrl, description } = (await req.json()) as {
      websiteUrl?: string;
      description?: string;
    };
    if (!websiteUrl && !description) {
      return NextResponse.json(
        { error: "Indica la URL de tu empresa o una descripción." },
        { status: 400 }
      );
    }
    const projectId = await ensureProject();
    const sb = getSupabase();
    runId = await startRun(projectId, "analyze");

    let scraped = "";
    if (websiteUrl) {
      scraped = await scrapeCompanySite(websiteUrl);
      if (!scraped) {
        throw new Error("No se pudo extraer contenido de la web (robots.txt o errores de red).");
      }
    }

    const profile = await generateJson(CompanyProfileSchema, [
      {
        role: "system",
        content:
          "Eres un analista B2B. Analiza la empresa del usuario y devuelve SOLO un objeto JSON " +
          'con las claves: "whatTheySell", "valueProposition", "currentClients", "tone", "language". ' +
          "tone = adjetivos (ej: profesional, cercano). language = código ISO (ej: es, en).",
      },
      {
        role: "user",
        content:
          (websiteUrl ? `Web de la empresa (${websiteUrl}):\n${scraped}\n\n` : "") +
          (description ? `Descripción del usuario:\n${description}` : ""),
      },
    ]);

    await sb
      .from("projects")
      .update({
        website_url: websiteUrl ?? null,
        website_description: description ?? null,
        company_profile: profile,
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId);

    await finishRun(runId, { profile });
    return NextResponse.json({ ok: true, profile });
  } catch (err) {
    if (runId) await failRun(runId, err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
