import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Acceso SOLO desde el servidor con service role key (ignora RLS).
let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en las variables de entorno.");
  }
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}
