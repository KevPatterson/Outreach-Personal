import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { ensureProject } from "@/lib/pipeline";

/**
 * Métricas por campaña: enviados, rebotes (failed), respuestas,
 * respuestas positivas (interesado) y tasa de respuesta.
 */
export async function GET() {
  try {
    const projectId = await ensureProject();
    const sb = getSupabase();
    const { data: campaigns } = await sb
      .from("campaigns")
      .select("id, name")
      .eq("project_id", projectId);

    const result = [];
    for (const campaign of campaigns ?? []) {
      const { data: emails } = await sb
        .from("emails")
        .select("id, status, replies(classification)")
        .eq("campaign_id", campaign.id);

      const list = emails ?? [];
      const sent = list.filter((e) => e.status === "sent").length;
      const bounced = list.filter((e) => e.status === "failed").length;
      const replies = list.flatMap(
        (e) => (e.replies as unknown as { classification: string }[]) ?? []
      );
      const positive = replies.filter((r) => r.classification === "interesado").length;

      result.push({
        campaignId: campaign.id,
        name: campaign.name,
        sent,
        bounced,
        replies: replies.length,
        positiveReplies: positive,
        responseRate: sent > 0 ? Math.round((replies.length / sent) * 1000) / 10 : 0,
      });
    }
    return NextResponse.json({ metrics: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
