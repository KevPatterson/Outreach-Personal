import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

type Params = { params: { id: string } };

/** Rechazar un borrador (no se enviará). */
export async function POST(_req: Request, { params }: Params) {
  try {
    const sb = getSupabase();
    await sb
      .from("emails")
      .update({ status: "rejected", updated_at: new Date().toISOString() })
      .eq("id", params.id)
      .eq("status", "draft");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
