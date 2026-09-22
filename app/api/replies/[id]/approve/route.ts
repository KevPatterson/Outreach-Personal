import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { sendEmail } from "@/lib/smtp";
import { getSetting } from "@/lib/settings";

type Params = { params: { id: string } };

/**
 * Aprobar y ENVIAR la respuesta a una réplica del prospecto.
 * Nunca se envía automáticamente: solo ocurre tras esta aprobación manual.
 */
export async function POST(_req: Request, { params }: Params) {
  try {
    const sb = getSupabase();
    const { data: reply } = await sb
      .from("replies")
      .select("*, emails(subject, campaign_id)")
      .eq("id", params.id)
      .single();
    if (!reply || reply.draft_status !== "pending" || !reply.proposed_reply) {
      return NextResponse.json(
        { error: "Respuesta no válida o ya enviada." },
        { status: 400 }
      );
    }

    const settings = await getSetting<{ dryRun: boolean }>("limits");
    if (settings.dryRun) {
      return NextResponse.json(
        { error: "Modo simulación activo: desactívalo en Ajustes para enviar." },
        { status: 409 }
      );
    }

    const original = reply.emails as unknown as { subject: string };
    await sendEmail({
      to: reply.from_email,
      subject: `Re: ${original.subject}`,
      text: reply.proposed_reply,
    });
    await sb
      .from("replies")
      .update({ draft_status: "sent", sent_at: new Date().toISOString() })
      .eq("id", params.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
