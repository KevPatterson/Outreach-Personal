import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

/**
 * Lista de correos (borradores para revisión, o enviados para histórico).
 * Query: ?status=draft|approved|sent|failed|rejected
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const sb = getSupabase();
    let query = sb
      .from("emails")
      .select("*, contacts(full_name, role, email, email_origin)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw error;
    return NextResponse.json({ emails: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
