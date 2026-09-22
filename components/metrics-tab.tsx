"use client";

import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import { cn } from "@/lib/utils";

interface Metric {
  campaignId: string;
  name: string;
  sent: number;
  bounced: number;
  replies: number;
  positiveReplies: number;
  responseRate: number;
}

interface ReplyItem {
  id: string;
  from_email: string;
  subject: string;
  classification: string;
  proposed_reply: string | null;
  draft_status: string;
  emails: { subject: string; contacts: { full_name: string } | null } | null;
}

interface Settings {
  limits: { dailyLimit: number; dryRun: boolean };
  signature: { name: string; title: string; phone: string };
}

/** Pestaña "Envíos y respuestas": métricas por campaña + gestión de réplicas. */
export function MetricsTab() {
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [replies, setReplies] = useState<ReplyItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [mRes, rRes, sRes] = await Promise.all([
      fetch("/api/metrics"),
      fetch("/api/replies"),
      fetch("/api/settings"),
    ]);
    if (mRes.ok) setMetrics(((await mRes.json()) as { metrics: Metric[] }).metrics);
    if (rRes.ok) setReplies(((await rRes.json()) as { replies: ReplyItem[] }).replies);
    if (sRes.ok) setSettings(await sRes.json());
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  async function saveSettings(next: Settings) {
    setSettings(next);
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dailyLimit: next.limits.dailyLimit,
        dryRun: next.limits.dryRun,
        signature: next.signature,
      }),
    });
  }

  async function sendReply(id: string) {
    const res = await fetch(`/api/replies/${id}/approve`, { method: "POST" });
    const data = await res.json();
    setMessage(res.ok ? "Respuesta enviada." : data.error);
    await load();
  }

  async function rejectReply(id: string) {
    await fetch(`/api/replies/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft_status: "rejected" }),
    });
    await load();
  }

  const CLASS_LABEL: Record<string, string> = {
    interesado: "Interesado",
    no_ahora: "No ahora",
    no_interesado: "No interesado",
    baja: "Baja",
    fuera_oficina: "Fuera de oficina",
    otro: "Otro",
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      {settings && (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-3 text-sm font-semibold text-zinc-100">Ajustes de envío</h3>
          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={settings.limits.dryRun}
                onChange={(e) =>
                  saveSettings({
                    ...settings,
                    limits: { ...settings.limits, dryRun: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-green-500"
              />
              Modo simulación (dry-run)
            </label>
            <label className="flex items-center gap-2 text-sm text-muted">
              Límite diario
              <input
                type="number"
                min={1}
                max={500}
                value={settings.limits.dailyLimit}
                onChange={(e) =>
                  saveSettings({
                    ...settings,
                    limits: { ...settings.limits, dailyLimit: Number(e.target.value) },
                  })
                }
                className="w-20 rounded border border-border bg-background px-2 py-1 text-sm outline-none focus:border-primary"
              />
            </label>
          </div>
          <p className="mt-2 text-xs text-muted">
            Con dry-run activo el cron marca los correos como enviados sin enviarlos
            (prueba el flujo completo sin riesgo). Desactívalo solo cuando estés listo.
          </p>
        </section>
      )}

      {message && (
        <p className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-primary">
          {message}
        </p>
      )}

      <section>
        <h3 className="mb-3 text-sm font-semibold text-zinc-100">Métricas por campaña</h3>
        {metrics.length === 0 ? (
          <p className="text-sm text-muted">Aún no hay campañas.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-xs uppercase text-muted">
                <tr>
                  <th className="px-3 py-2">Campaña</th>
                  <th className="px-3 py-2 text-right">Enviados</th>
                  <th className="px-3 py-2 text-right">Rebotes</th>
                  <th className="px-3 py-2 text-right">Respuestas</th>
                  <th className="px-3 py-2 text-right">Positivas</th>
                  <th className="px-3 py-2 text-right">Tasa</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map((m) => (
                  <tr key={m.campaignId} className="border-t border-border">
                    <td className="px-3 py-2 text-zinc-200">{m.name}</td>
                    <td className="px-3 py-2 text-right text-muted">{m.sent}</td>
                    <td className="px-3 py-2 text-right text-red-400">{m.bounced}</td>
                    <td className="px-3 py-2 text-right text-muted">{m.replies}</td>
                    <td className="px-3 py-2 text-right text-primary">{m.positiveReplies}</td>
                    <td className="px-3 py-2 text-right text-muted">{m.responseRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-3 text-sm font-semibold text-zinc-100">Respuestas recibidas</h3>
        {replies.length === 0 ? (
          <p className="text-sm text-muted">
            El cron de IMAP lee la bandeja cada 10 minutos y clasifica las respuestas aquí.
          </p>
        ) : (
          <div className="space-y-3">
            {replies.map((r) => (
              <div key={r.id} className="rounded-xl border border-border bg-surface p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-zinc-100">
                    {r.from_email}
                    <span
                      className={cn(
                        "ml-2 rounded-full px-2 py-0.5 text-xs font-semibold",
                        r.classification === "interesado"
                          ? "bg-primary/15 text-primary"
                          : r.classification === "baja"
                            ? "bg-red-500/15 text-red-400"
                            : "bg-zinc-500/15 text-muted"
                      )}
                    >
                      {CLASS_LABEL[r.classification] ?? r.classification}
                    </span>
                  </p>
                  <p className="text-xs text-muted">Re: {r.emails?.subject}</p>
                </div>
                {r.proposed_reply && r.draft_status === "pending" && (
                  <div className="mb-2">
                    <p className="mb-1 text-xs font-medium uppercase text-muted">
                      Borrador propuesto (requiere tu aprobación)
                    </p>
                    <textarea
                      value={r.proposed_reply}
                      rows={4}
                      onChange={(e) =>
                        fetch(`/api/replies/${r.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ proposed_reply: e.target.value }),
                        })
                      }
                      className="w-full rounded border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                    />
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() => sendReply(r.id)}
                        className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1.5 text-xs font-semibold text-black hover:bg-primary-hover"
                      >
                        <Send className="h-3.5 w-3.5" /> Aprobar y enviar
                      </button>
                      <button
                        onClick={() => rejectReply(r.id)}
                        className="rounded border border-border px-3 py-1.5 text-xs text-muted"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                )}
                {r.draft_status === "sent" && (
                  <p className="text-xs text-primary">Respuesta enviada.</p>
                )}
                {r.draft_status === "rejected" && (
                  <p className="text-xs text-muted">Descartada.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
