import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";

const UpdateCampaignSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  target_role: z.string().optional(),
  location_query: z.string().optional(),
  company_size: z.string().optional(),
  fit_score: z.number().min(0).max(100).optional(),
  fit_justification: z.string().optional(),
});

type Params = { params: { id: string } };

/** Editar un segmento ICP. */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const parsed = UpdateCampaignSchema.parse(await req.json());
    const sb = getSupabase();
    const { data, error } = await sb
      .from("campaigns")
      .update({ ...parsed, updated_at: new Date().toISOString() })
      .eq("id", params.id)
      .select()
      .single();
    if (error) throw error;
    return NextResponse.json({ ok: true, campaign: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 400 }
    );
  }
}

/** Borrar un segmento ICP (cascada: empresas, contactos y correos asociados). */
export async function DELETE(_req: Request, { params }: Params) {
  try {
    const sb = getSupabase();
    const { error } = await sb.from("campaigns").delete().eq("id", params.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}
