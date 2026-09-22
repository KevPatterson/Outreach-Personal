"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2, RefreshCw } from "lucide-react";
import { Step, StepConnector, type StepStatus } from "./step";
import { cn } from "@/lib/utils";

/* ---------- Tipos ---------- */

interface ProjectState {
  project: {
    id: string;
    website_url: string | null;
    website_description: string | null;
    company_profile: {
      whatTheySell?: string;
      valueProposition?: string;
      currentClients?: string;
      tone?: string;
      language?: string;
    } | null;
  };
  pipeline: Record<string, { status: StepStatus; error: string | null }>;
  counts: {
    competitors: number;
    campaigns: number;
    companies: number;
    contacts: number;
    emails: Record<string, number>;
  };
}

interface Campaign {
  id: string;
  name: string;
  description: string;
  target_role: string;
  location_query: string;
  company_size: string;
  fit_score: number;
  fit_justification: string;
}

interface Competitor {
  id: string;
  name: string;
  website: string | null;
  summary: string;
  differentiation: string;
}

const STEPS: { key: string; title: string }[] = [
  { key: "analyze", title: "Investiga tu empresa" },
  { key: "competitors", title: "Explorar la competencia" },
  { key: "campaigns", title: "Definir campañas" },
  { key: "companies", title: "Encontrar clientes potenciales" },
  { key: "contacts", title: "Encontrar decisores" },
  { key: "emails", title: "Escribir correos" },
];

/* ---------- Componente principal ---------- */

export function PipelineTab({ onEmailsReady }: { onEmailsReady: (drafts: number) => void }) {
  const [state, setState] = useState<ProjectState | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [openStep, setOpenStep] = useState(0);
  const [runningStep, setRunningStep] = useState<string | null>(null);
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/project");
    if (!res.ok) return;
    const data = (await res.json()) as ProjectState;
    setState(data);
    setWebsiteUrl(data.project.website_url ?? "");
    setDescription(data.project.website_description ?? "");
    const cRes = await fetch("/api/metrics"); // reutilizamos auth; campañas via project? No: endpoint propio
    // Las campañas y competidores se cargan en endpoints dedicados dentro de cada paso.
    void cRes;
  }, []);

  const loadDetail = useCallback(async () => {
    const [cRes, kRes] = await Promise.all([
      fetch("/api/campaigns-list"),
      fetch("/api/competitors-list"),
    ]);
    if (cRes.ok) setCampaigns(((await cRes.json()) as { campaigns: Campaign[] }).campaigns);
    if (kRes.ok) setCompetitors(((await kRes.json()) as { competitors: Competitor[] }).competitors);
  }, []);

  useEffect(() => {
    refresh();
    loadDetail();
  }, [refresh, loadDetail]);

  // Polling mientras un paso está en curso.
  useEffect(() => {
    if (!runningStep) return;
    pollRef.current = setInterval(async () => {
      await refresh();
      await loadDetail();
      const st = state?.pipeline[runningStep]?.status;
      if (st === "done" || st === "error") {
        if (pollRef.current) clearInterval(pollRef.current);
        setRunningStep(null);
        if (runningStep === "emails") {
          const res = await fetch("/api/emails?status=draft");
          if (res.ok) {
            const d = (await res.json()) as { emails: unknown[] };
            onEmailsReady(d.emails.length);
          }
        }
      }
    }, 3000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [runningStep, state, refresh, loadDetail, onEmailsReady]);

  async function runStep(step: string, body?: unknown) {
    setError(null);
    setRunningStep(step);
    setOpenStep(STEPS.findIndex((s) => s.key === step));
    try {
      const res = await fetch(`/api/steps/${step}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Error en el paso.");
        setRunningStep(null);
      }
      // Si terminó rápido, actualizamos al momento; si no, el polling lo hará.
      await refresh();
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de red.");
      setRunningStep(null);
    }
  }

  function statusOf(key: string): StepStatus {
    if (runningStep === key) return "running";
    return state?.pipeline[key]?.status ?? "pending";
  }

  const canRun = (idx: number): boolean => {
    if (idx === 0) return true;
    return statusOf(STEPS[idx - 1].key) === "done";
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pb-32 pt-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-white">OutreachPersonal</h1>
        <p className="text-sm text-muted">
          Tu agente de prospección B2B. Completa los pasos en orden; puedes reintentar
          cualquiera sin repetir los anteriores.
        </p>
      </header>

      {/* Entrada de la empresa */}
      <div className="mb-6 rounded-xl border border-border bg-surface p-4">
        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">
          URL de tu empresa
        </label>
        <input
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://tuempresa.com"
          className="mb-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">
          ¿No tienes web? Describe tu negocio (opcional)
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Ej: Diseño web para clínicas dentales en España…"
          rows={2}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Wizard */}
      <div className="flex flex-col">
        {STEPS.map((step, idx) => (
          <div key={step.key}>
            <Step
              number={idx + 1}
              title={step.title}
              status={statusOf(step.key)}
              open={openStep === idx}
              onToggle={() => setOpenStep(openStep === idx ? -1 : idx)}
            >
              <StepBody
                stepKey={step.key}
                state={state}
                campaigns={campaigns}
                competitors={competitors}
                onRun={(body) => runStep(step.key, body)}
                disabled={!canRun(idx) || runningStep !== null}
                running={runningStep === step.key}
                onCampaignsChanged={loadDetail}
              />
            </Step>
            {idx < STEPS.length - 1 && (
              <StepConnector done={statusOf(step.key) === "done"} />
            )}
          </div>
        ))}
      </div>

      {/* Botón fijo inferior */}
      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-background/90 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 py-3">
          <button
            onClick={() => {
              const next = STEPS.findIndex((s) => statusOf(s.key) !== "done");
              const idx = next === -1 ? STEPS.length - 1 : next;
              const defaults: Record<string, unknown> = {
                analyze: { websiteUrl, description },
              };
              runStep(STEPS[idx].key, defaults[STEPS[idx].key]);
            }}
            disabled={runningStep !== null}
            className={cn(
              "w-full rounded-lg bg-primary py-3 text-sm font-semibold text-black transition",
              "hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            )}
          >
            {runningStep ? "Procesando…" : "Comenzar"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Contenido de cada paso ---------- */

function StepBody({
  stepKey,
  state,
  campaigns,
  competitors,
  onRun,
  disabled,
  running,
  onCampaignsChanged,
}: {
  stepKey: string;
  state: ProjectState | null;
  campaigns: Campaign[];
  competitors: Competitor[];
  onRun: (body?: unknown) => void;
  disabled: boolean;
  running: boolean;
  onCampaignsChanged: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);

  if (stepKey === "analyze") {
    const p = state?.project.company_profile;
    return (
      <div className="space-y-2 text-sm">
        {p ? (
          <>
            <Field label="Qué vende" value={p.whatTheySell} />
            <Field label="Propuesta de valor" value={p.valueProposition} />
            <Field label="Clientes actuales" value={p.currentClients} />
            <Field label="Tono" value={p.tone} />
            <Field label="Idioma" value={p.language} />
          </>
        ) : (
          <p className="text-muted">
            Pulsa el botón para analizar tu empresa (usa la URL o la descripción de arriba).
          </p>
        )}
        <RunButton onClick={() => onRun()} disabled={disabled} running={running} />
      </div>
    );
  }

  if (stepKey === "competitors") {
    return (
      <div className="space-y-3">
        {competitors.length === 0 && (
          <p className="text-sm text-muted">Aún no hay competidores. Genera la lista.</p>
        )}
        {competitors.map((c) => (
          <div key={c.id} className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-zinc-100">{c.name}</p>
              {c.website && (
                <a href={c.website} target="_blank" rel="noreferrer" className="text-xs text-primary">
                  web
                </a>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">{c.summary}</p>
            <p className="mt-1 text-xs text-zinc-400">
              <span className="font-medium text-primary/80">Tu ventaja:</span> {c.differentiation}
            </p>
          </div>
        ))}
        <RunButton onClick={() => onRun()} disabled={disabled} running={running} />
      </div>
    );
  }

  if (stepKey === "campaigns") {
    return (
      <div className="space-y-3">
        {campaigns.length === 0 && (
          <p className="text-sm text-muted">
            Se generarán 3-5 segmentos ICP con fit score. Podrás editarlos después.
          </p>
        )}
        {campaigns.map((c) =>
          editing === c.id ? (
            <CampaignEditor
              key={c.id}
              campaign={c}
              onSaved={() => {
                setEditing(null);
                onCampaignsChanged();
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <div key={c.id} className="rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-zinc-100">{c.name}</p>
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-semibold",
                      c.fit_score >= 70
                        ? "bg-primary/15 text-primary"
                        : c.fit_score >= 40
                          ? "bg-yellow-500/15 text-yellow-400"
                          : "bg-red-500/15 text-red-400"
                    )}
                  >
                    Fit {c.fit_score}/100
                  </span>
                  <button onClick={() => setEditing(c.id)} className="text-muted hover:text-zinc-200">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={async () => {
                      await fetch(`/api/campaigns/${c.id}`, { method: "DELETE" });
                      onCampaignsChanged();
                    }}
                    className="text-muted hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p className="mt-1 text-xs text-muted">{c.description}</p>
              <p className="mt-1 text-xs text-zinc-400">
                {c.target_role} · {c.location_query} · {c.company_size}
              </p>
              <p className="mt-1 text-xs italic text-muted">{c.fit_justification}</p>
            </div>
          )
        )}
        <NewCampaign onCreated={onCampaignsChanged} />
        <RunButton onClick={() => onRun()} disabled={disabled} running={running} />
      </div>
    );
  }

  const countFor: Record<string, number | undefined> = {
    companies: state?.counts.companies,
    contacts: state?.counts.contacts,
    emails: state?.counts.emails.draft,
  };

  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted">
        {stepKey === "companies" &&
          `Empresas encontradas hasta ahora: ${state?.counts.companies ?? 0}. Se procesan por lotes; puedes repetir el paso para ampliar.`}
        {stepKey === "contacts" &&
          `Decisores encontrados: ${state?.counts.contacts ?? 0}. Los emails inferidos se validan con registros MX (nunca por SMTP).`}
        {stepKey === "emails" &&
          `Borradores generados: ${state?.counts.emails.draft ?? 0}. Tras generar, revísalos y aprueba antes de enviar.`}
      </p>
      <RunButton onClick={() => onRun()} disabled={disabled} running={running} />
      <p className="text-xs text-muted">Actual: {countFor[stepKey] ?? 0}</p>
    </div>
  );
}

function Field({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <p className="text-sm">
      <span className="font-medium text-zinc-300">{label}:</span>{" "}
      <span className="text-muted">{value}</span>
    </p>
  );
}

function RunButton({
  onClick,
  disabled,
  running,
}: {
  onClick: () => void;
  disabled: boolean;
  running: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled && !running}
      className={cn(
        "mt-2 inline-flex items-center gap-2 rounded-lg border border-primary/50 px-4 py-2",
        "text-sm font-medium text-primary transition hover:bg-primary/10",
        "disabled:cursor-not-allowed disabled:opacity-40"
      )}
    >
      <RefreshCw className={cn("h-4 w-4", running && "animate-spin")} />
      {running ? "Ejecutando…" : "Ejecutar paso"}
    </button>
  );
}

/* ---------- Editor de campañas ---------- */

function CampaignEditor({
  campaign,
  onSaved,
  onCancel,
}: {
  campaign: Campaign;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(campaign);

  async function save() {
    await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    onSaved();
  }

  return (
    <div className="space-y-2 rounded-lg border border-primary/40 p-3">
      {(["name", "description", "target_role", "location_query", "company_size", "fit_justification"] as const).map(
        (k) => (
          <input
            key={k}
            value={form[k]}
            onChange={(e) => setForm({ ...form, [k]: e.target.value })}
            placeholder={k}
            className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
          />
        )
      )}
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={0}
          max={100}
          value={form.fit_score}
          onChange={(e) => setForm({ ...form, fit_score: Number(e.target.value) })}
          className="w-20 rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
        />
        <button onClick={save} className="rounded bg-primary px-3 py-1 text-xs font-semibold text-black">
          Guardar
        </button>
        <button onClick={onCancel} className="rounded border border-border px-3 py-1 text-xs text-muted">
          Cancelar
        </button>
      </div>
    </div>
  );
}

function NewCampaign({ onCreated }: { onCreated: () => void }) {
  const empty: Campaign = {
    id: "",
    name: "",
    description: "",
    target_role: "",
    location_query: "",
    company_size: "",
    fit_score: 50,
    fit_justification: "",
  };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 text-xs text-primary hover:underline"
      >
        <Plus className="h-3.5 w-3.5" /> Añadir segmento manualmente
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
      {(["name", "description", "target_role", "location_query", "company_size"] as const).map((k) => (
        <input
          key={k}
          value={form[k]}
          onChange={(e) => setForm({ ...form, [k]: e.target.value })}
          placeholder={k.replace("_", " ")}
          className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
        />
      ))}
      <div className="flex gap-2">
        <button
          onClick={async () => {
            await fetch("/api/campaigns", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(form),
            });
            setForm(empty);
            setOpen(false);
            onCreated();
          }}
          className="rounded bg-primary px-3 py-1 text-xs font-semibold text-black"
        >
          Crear
        </button>
        <button onClick={() => setOpen(false)} className="rounded border border-border px-3 py-1 text-xs text-muted">
          Cancelar
        </button>
      </div>
    </div>
  );
}
