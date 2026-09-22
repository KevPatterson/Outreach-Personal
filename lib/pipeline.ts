import { getSupabase } from "./supabase";

export type StepName = "analyze" | "competitors" | "campaigns" | "companies" | "contacts" | "emails";
export type RunStatus = "pending" | "running" | "done" | "error";

/** Registra el inicio de un paso del pipeline. Devuelve el run_id. */
export async function startRun(projectId: string, step: StepName): Promise<string> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from("pipeline_runs")
    .insert({ project_id: projectId, step, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

/** Marca un paso como completado y guarda un resumen del resultado. */
export async function finishRun(runId: string, result: Record<string, unknown>): Promise<void> {
  const sb = getSupabase();
  const { error } = await sb
    .from("pipeline_runs")
    .update({
      status: "done",
      result,
      finished_at: new Date().toISOString(),
    })
    .eq("id", runId);
  if (error) throw error;
}

/** Marca un paso como fallido con su mensaje de error. */
export async function failRun(runId: string, errorMessage: string): Promise<void> {
  const sb = getSupabase();
  await sb
    .from("pipeline_runs")
    .update({ status: "error", error: errorMessage.slice(0, 2000), finished_at: new Date().toISOString() })
    .eq("id", runId);
}

/** Obtiene el último estado de cada paso para un proyecto. */
export async function getPipelineStatus(projectId: string) {
  const sb = getSupabase();
  const { data, error } = await sb
    .from("pipeline_runs")
    .select("step, status, error, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const latest: Record<string, { status: string; error: string | null }> = {};
  for (const row of data ?? []) {
    if (!latest[row.step]) latest[row.step] = { status: row.status, error: row.error };
  }
  return latest;
}

/** Crea el proyecto del usuario si no existe y devuelve su id. */
export async function ensureProject(): Promise<string> {
  const sb = getSupabase();
  const { data } = await sb
    .from("projects")
    .select("id")
    .eq("user_id", "single-user")
    .maybeSingle();
  if (data) return data.id as string;
  const { data: created, error } = await sb
    .from("projects")
    .insert({ user_id: "single-user" })
    .select("id")
    .single();
  if (error) throw error;
  return created.id as string;
}
