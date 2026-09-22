import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";

const EditDraftSchema = z.object({
  subject: z.string().min(1).max(150).optional(),
  body: z.string().min(1).max(5000).optional(),
});

type Params = { params: { id: string } };

/** Editar el asunto o cuerpo de un borrador antes de aprobarlo. */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const parsed = EditDraftSchema.parse(await req.json());
    const sb = getSupabase();
    const { data, error } = await sb
      .from("emails")
      .update({ ...parsed, updated_at: new Date().toISOString() })
      .eq("id", params.id)
      .eq("status", "draft") // solo borradores son editables
      .select()
      .single();
    if (error || !data) {
      return NextResponse.json(
        { error: "Borrador no encontrado o ya procesado." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, email: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 400 }
    );
  }
}
