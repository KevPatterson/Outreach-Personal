import { getSupabase } from "./supabase";

export interface AppSettings {
  dailyLimit: number;
  dryRun: boolean;
}

const DEFAULTS: AppSettings = { dailyLimit: 30, dryRun: true };

/** Lee la configuración de la app (límites, dry-run, firma...). */
export async function getSetting<T>(key: string): Promise<T> {
  const sb = getSupabase();
  const { data } = await sb.from("settings").select("value").eq("key", key).maybeSingle();
  return { ...DEFAULTS, ...(data?.value ?? {}) } as T;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const sb = getSupabase();
  const { error } = await sb
    .from("settings")
    .upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw error;
}
