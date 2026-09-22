import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { ensureProject, getPipelineStatus } from "@/lib/pipeline";

/** Estado general: proyecto, pasos del pipeline y contadores por paso. */
export async function GET() {
  try {
    const sb = getSupabase();
    const projectId = await ensureProject();

    const { data: project } = await sb
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .single();

    const pipeline = await getPipelineStatus(projectId);

    const [
      { count: competitors },
      { data: campaigns },
      { count: companies },
      { count: contacts },
      { data: emailCounts },
    ] = await Promise.all([
      sb.from("competitors").select("*", { count: "exact", head: true }).eq("project_id", projectId),
      sb.from("campaigns").select("*").eq("project_id", projectId),
      sb.from("companies").select("*", { count: "exact", head: true }).in(
        "campaign_id",
        (campaigns ?? []).map((c) => c.id)
      ),
      sb.from("contacts").select("*", { count: "exact", head: true }),
      sb.from("emails").select("status"),
    ]);

    const emailStats: Record<string, number> = {};
    for (const e of emailCounts ?? []) {
      emailStats[e.status] = (emailStats[e.status] ?? 0) + 1;
    }

    return NextResponse.json({
      project,
      pipeline,
      counts: {
        competitors: competitors ?? 0,
        campaigns: (campaigns ?? []).length,
        companies: companies ?? 0,
        contacts: contacts ?? 0,
        emails: emailStats,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
