import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { sendEmail } from "@/lib/smtp";
import { getSetting, setSetting } from "@/lib/settings";
import { isSuppressed, suppressEmail } from "@/lib/suppression";
import { sleep } from "@/lib/utils";

export const maxDuration = 300; // permite varios envíos con pausas por invocación

/** Firma y enlace de baja que se añaden a cada correo (texto plano). */
function footer(email: string): string {
  return (
    "\n\n---\n" +
    "Si no te interesa recibir más correos, responde con la palabra BAJA " +
    "y te daremos de baja de inmediato.\n" +
    `(Referencia: ${email})`
  );
}

function cronAuthOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // sin secreto configurado: abierto (ponlo en producción)
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

/**
 * Cron de envío (Vercel Cron, cada 5 min).
 * - Respeta dry-run, límite diario y lista de supresión.
 * - Solo envía correos con status=approved (aprobados manualmente).
 * - En dry-run solo marca como "sent" sin enviar (simulación).
 * - Pausa aleatoria de 60 a 180 s entre envíos reales.
 */
export async function GET(req: Request) {
  if (!cronAuthOk(req)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const sb = getSupabase();
    const settings = await getSetting<{ dailyLimit: number; dryRun: boolean }>("limits");

    // Contador diario: guardamos el día junto al contador en settings.
    const today = new Date().toISOString().slice(0, 10);
    const counter = await getSetting<{ date: string; count: number }>("daily_counter");
    const usedToday = counter.date === today ? counter.count : 0;
    const remaining = settings.dailyLimit - usedToday;
    if (remaining <= 0) {
      return NextResponse.json({ ok: true, message: "Límite diario alcanzado." });
    }

    const { data: queue } = await sb
      .from("emails")
      .select("id, subject, body, contacts(email, full_name)")
      .eq("status", "approved")
      .order("updated_at", { ascending: true })
      .limit(Math.min(remaining, 5)); // máx. 5 por invocación para no superar el timeout

    let sent = 0;
    for (const item of queue ?? []) {
      const contact = item.contacts as unknown as { email: string };
      const to = contact.email.toLowerCase();

      if (await isSuppressed(to)) {
        await sb.from("emails").update({ status: "rejected" }).eq("id", item.id);
        continue;
      }

      try {
        if (!settings.dryRun) {
          await sendEmail({
            to,
            subject: item.subject,
            text: item.body + footer(to),
          });
        }
        await sb
          .from("emails")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id);
        sent++;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Un rechazo SMTP (5xx / relay) se trata como rebote: suprimir destinatario.
        await sb.from("emails").update({ status: "failed", error: message }).eq("id", item.id);
        if (/5\d\d|relay|denied|reject/i.test(message)) {
          await suppressEmail(to, "bounce");
        }
      }

      // Pausa aleatoria 60-180 s entre envíos (con margen para el timeout de Vercel).
      if (!settings.dryRun && sent > 0 && sent < (queue?.length ?? 0)) {
        const { randomInt } = await import("@/lib/utils");
        await sleep(randomInt(60, 180) * 1000);
      }
    }

    await setSetting("daily_counter", { date: today, count: usedToday + sent });
    return NextResponse.json({ ok: true, sent, dryRun: settings.dryRun });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
