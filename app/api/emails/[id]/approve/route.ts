import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { isSuppressed } from "@/lib/suppression";

type Params = { params: { id: string } };

/** Aprobar un borrador: queda en cola para el cron de envío. */
export async function POST(_req: Request, { params }: Params) {
  try {
    const sb = getSupabase();
    const { data: email } = await sb
      .from("emails")
      .select("id, status, contacts(email)")
      .eq("id", params.id)
      .single();
    if (!email || email.status !== "draft") {
      return NextResponse.json({ error: "Borrador no válido." }, { status: 400 });
    }
    const contactEmail = (email.contacts as unknown as { email: string }).email;
    if (await isSuppressed(contactEmail)) {
      return NextResponse.json(
        { error: "Este destinatario está en la lista de supresión." },
        { status: 409 }
      );
    }
    await sb
      .from("emails")
      .update({ status: "approved", updated_at: new Date().toISOString() })
      .eq("id", params.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
