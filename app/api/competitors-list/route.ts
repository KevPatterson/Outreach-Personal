import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { ensureProject } from "@/lib/pipeline";

/** Lista de competidores del proyecto (paso 2). */
export async function GET() {
  try {
    const projectId = await ensureProject();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("competitors")
      .select("*")
      .eq("project_id", projectId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ competitors: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
