import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { ensureProject } from "@/lib/pipeline";

const CreateCampaignSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  target_role: z.string().default(""),
  location_query: z.string().default(""),
  company_size: z.string().default(""),
  fit_score: z.number().min(0).max(100).default(50),
  fit_justification: z.string().default(""),
});

/** Crear un segmento ICP manualmente (además de los generados por el LLM). */
export async function POST(req: Request) {
  try {
    const parsed = CreateCampaignSchema.parse(await req.json());
    const projectId = await ensureProject();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("campaigns")
      .insert({ project_id: projectId, ...parsed })
      .select()
      .single();
    if (error) throw error;
    return NextResponse.json({ ok: true, campaign: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 400 }
    );
  }
}
