import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { fetchReplies } from "@/lib/imap";
import { generateJson } from "@/lib/llm";
import { suppressEmail } from "@/lib/suppression";

export const maxDuration = 60;

const ClassificationSchema = z.object({
  classification: z.enum([
    "interesado", "no_ahora", "no_interesado", "baja", "fuera_oficina", "otro",
  ]),
  proposed_reply: z.string(),
});

function cronAuthOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

/**
 * Cron de respuestas (cada 10 min): lee INBOX por IMAP, asocia cada mensaje
 * a un correo enviado (por email del contacto), lo clasifica con el LLM y
 * propone un borrador de respuesta. NUNCA envía nada: la aprobación es manual.
 */
export async function GET(req: Request) {
  if (!cronAuthOk(req)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const sb = getSupabase();
    const messages = await fetchReplies(7, 30);

    // Índice de contactos por email para asociar respuestas a envíos.
    const { data: sentEmails } = await sb
      .from("emails")
      .select("id, contacts(email)")
      .eq("status", "sent");
    const byEmail = new Map<string, string>();
    for (const e of sentEmails ?? []) {
      const c = e.contacts as unknown as { email: string };
      byEmail.set(c.email.toLowerCase(), e.id as string);
    }

    let processed = 0;
    for (const msg of messages) {
      const emailId = byEmail.get(msg.from.toLowerCase());
      if (!emailId) continue; // no es respuesta a nuestros envíos

      const { data: dup } = await sb
        .from("replies")
        .select("id")
        .eq("email_id", emailId)
        .eq("from_email", msg.from.toLowerCase())
        .maybeSingle();
      if (dup) continue;

      const classified = await generateJson(ClassificationSchema, [
        {
          role: "system",
          content:
            "Clasifica la respuesta de un prospecto a un correo comercial. " +
            "Categorías: interesado, no_ahora, no_interesado, baja, fuera_oficina, otro. " +
            "Redacta un borrador de respuesta breve, cordial y en el mismo idioma del mensaje. " +
            'Devuelve SOLO JSON: { "classification", "proposed_reply" }.',
        },
        {
          role: "user",
          content: `De: ${msg.from}\nAsunto: ${msg.subject}\n\n${msg.body.slice(0, 3000)}`,
        },
      ]);

      await sb.from("replies").insert({
        email_id: emailId,
        from_email: msg.from.toLowerCase(),
        subject: msg.subject,
        body: msg.body,
        classification: classified.classification,
        proposed_reply: classified.proposed_reply,
      });

      // Petición de baja: suprimir de inmediato y no reenviar nunca más.
      if (classified.classification === "baja") {
        await suppressEmail(msg.from, "unsubscribe");
      }
      processed++;
    }

    return NextResponse.json({ ok: true, processed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
