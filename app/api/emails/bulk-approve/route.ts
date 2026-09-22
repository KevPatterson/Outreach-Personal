import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { getSuppressedEmails } from "@/lib/suppression";

const BulkSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) });

/** Aprobar varios borradores de golpe (los suprimidos se omiten). */
export async function POST(req: Request) {
  try {
    const { ids } = BulkSchema.parse(await req.json());
    const sb = getSupabase();
    const suppressed = await getSuppressedEmails();

    const { data: drafts } = await sb
      .from("emails")
      .select("id, contacts(email)")
      .in("id", ids)
      .eq("status", "draft");

    const approvable = (drafts ?? [])
      .filter((d) => {
        const email = (d.contacts as unknown as { email: string }).email;
        return !suppressed.has(email.toLowerCase());
      })
      .map((d) => d.id as string);

    if (approvable.length) {
      await sb
        .from("emails")
        .update({ status: "approved", updated_at: new Date().toISOString() })
        .in("id", approvable);
    }
    return NextResponse.json({ ok: true, approved: approvable.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 400 }
    );
  }
}
