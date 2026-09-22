import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { ensureProject } from "@/lib/pipeline";

/** Lista de campañas del proyecto (para edición en el paso 3). */
export async function GET() {
  try {
    const projectId = await ensureProject();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("campaigns")
      .select("*")
      .eq("project_id", projectId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ campaigns: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
