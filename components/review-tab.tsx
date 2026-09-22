"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X, Save } from "lucide-react";
import { cn } from "@/lib/utils";

interface DraftEmail {
  id: string;
  subject: string;
  body: string;
  status: string;
  contacts: {
    full_name: string;
    role: string | null;
    email: string;
    email_origin: "found" | "inferred" | null;
  } | null;
}

/** Pestaña de revisión: lista de borradores editables con aprobación individual y en bloque. */
export function ReviewTab({ refreshKey }: { refreshKey: number }) {
  const [drafts, setDrafts] = useState<DraftEmail[]>([]);
  const [edits, setEdits] = useState<Record<string, { subject: string; body: string }>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/emails?status=draft");
    if (res.ok) setDrafts(((await res.json()) as { emails: DraftEmail[] }).emails);
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function act(id: string, action: "approve" | "reject") {
    await fetch(`/api/emails/${id}/${action}`, { method: "POST" });
    setSelected((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
    await load();
  }

  async function saveEdit(id: string) {
    const edit = edits[id];
    if (!edit) return;
    await fetch(`/api/emails/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edit),
    });
    setEdits((e) => {
      const n = { ...e };
      delete n[id];
      return n;
    });
    await load();
  }

  async function approveSelected() {
    const res = await fetch("/api/emails/bulk-approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: Array.from(selected) }),
    });
    const data = await res.json();
    setMessage(
      res.ok
        ? `${data.approved} correos aprobados. El cron los enviará según el límite diario.`
        : data.error
    );
    setSelected(new Set());
    await load();
  }

  if (drafts.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-muted">
        No hay borradores pendientes. Genera correos en el paso 6 del pipeline.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Revisión de correos</h2>
        <button
          onClick={approveSelected}
          disabled={selected.size === 0}
          className={cn(
            "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-black",
            "hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"
          )}
        >
          Aprobar seleccionados ({selected.size})
        </button>
      </div>
      {message && (
        <p className="mb-4 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-primary">
          {message}
        </p>
      )}
      <div className="space-y-3">
        {drafts.map((d) => {
          const edit = edits[d.id] ?? { subject: d.subject, body: d.body };
          const dirty = edits[d.id] !== undefined;
          return (
            <div key={d.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="mb-2 flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selected.has(d.id)}
                  onChange={(e) => {
                    setSelected((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(d.id);
                      else n.delete(d.id);
                      return n;
                    });
                  }}
                  className="h-4 w-4 accent-green-500"
                />
                <div className="flex-1">
                  <p className="text-sm font-medium text-zinc-100">
                    {d.contacts?.full_name}
                    <span className="ml-2 text-xs font-normal text-muted">
                      {d.contacts?.role} · {d.contacts?.email}
                    </span>
                  </p>
                  <p className="text-xs text-muted">
                    email {d.contacts?.email_origin === "inferred" ? "inferido (MX válido)" : "encontrado en web"}
                  </p>
                </div>
                <button
                  onClick={() => act(d.id, "approve")}
                  className="rounded-md bg-primary/15 p-2 text-primary hover:bg-primary/25"
                  title="Aprobar"
                >
                  <Check className="h-4 w-4" />
                </button>
                <button
                  onClick={() => act(d.id, "reject")}
                  className="rounded-md bg-red-500/10 p-2 text-red-400 hover:bg-red-500/20"
                  title="Rechazar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                value={edit.subject}
                onChange={(e) => setEdits({ ...edits, [d.id]: { ...edit, subject: e.target.value } })}
                className="mb-2 w-full rounded border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
              <textarea
                value={edit.body}
                onChange={(e) => setEdits({ ...edits, [d.id]: { ...edit, body: e.target.value } })}
                rows={6}
                className="w-full rounded border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
              {dirty && (
                <button
                  onClick={() => saveEdit(d.id)}
                  className="mt-2 inline-flex items-center gap-1 rounded border border-primary/50 px-3 py-1 text-xs text-primary"
                >
                  <Save className="h-3.5 w-3.5" /> Guardar cambios
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
