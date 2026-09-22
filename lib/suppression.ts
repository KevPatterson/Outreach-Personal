import { getSupabase } from "./supabase";

/** Comprueba si un email está en la lista de supresión. */
export async function isSuppressed(email: string): Promise<boolean> {
  const sb = getSupabase();
  const { data } = await sb
    .from("suppression_list")
    .select("email")
    .eq("email", email.toLowerCase())
    .maybeSingle();
  return !!data;
}

/** Añade un email a la lista de supresión (idempotente). */
export async function suppressEmail(email: string, reason: "unsubscribe" | "bounce" | "manual"): Promise<void> {
  const sb = getSupabase();
  await sb
    .from("suppression_list")
    .upsert({ email: email.toLowerCase(), reason }, { onConflict: "email" });
}

/** Devuelve todos los emails suprimidos (para filtrar antes de enviar). */
export async function getSuppressedEmails(): Promise<Set<string>> {
  const sb = getSupabase();
  const { data } = await sb.from("suppression_list").select("email");
  return new Set((data ?? []).map((r) => (r.email as string).toLowerCase()));
}
