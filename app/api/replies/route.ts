import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

/** Lista de respuestas recibidas con su clasificación y borrador propuesto. */
export async function GET() {
  try {
    const sb = getSupabase();
    const { data, error } = await sb
      .from("replies")
      .select("*, emails(subject, contacts(full_name, email))")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return NextResponse.json({ replies: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
