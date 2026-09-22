import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";

const PatchSchema = z.object({
  proposed_reply: z.string().min(1).optional(),
  draft_status: z.enum(["pending", "rejected"]).optional(),
});

type Params = { params: { id: string } };

/** Editar el borrador propuesto o descartar la respuesta. */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const parsed = PatchSchema.parse(await req.json());
    const sb = getSupabase();
    const { error } = await sb
      .from("replies")
      .update(parsed)
      .eq("id", params.id)
      .neq("draft_status", "sent");
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 400 }
    );
  }
}
