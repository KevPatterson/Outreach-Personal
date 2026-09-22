"use client";

import { useEffect, useState } from "react";
import { PipelineTab } from "@/components/pipeline-tab";
import { ReviewTab } from "@/components/review-tab";
import { MetricsTab } from "@/components/metrics-tab";
import { cn } from "@/lib/utils";

type Tab = "pipeline" | "review" | "metrics";

export default function Home() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("pipeline");
  const [reviewKey, setReviewKey] = useState(0);

  // Comprobamos la sesión en el primer render (la cookie la crea /api/auth/login).
  useEffect(() => {
    fetch("/api/project")
      .then((r) => setAuthed(r.ok))
      .catch(() => setAuthed(false));
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      setAuthed(true);
    } else {
      setLoginError("Contraseña incorrecta.");
    }
  }

  if (authed === null) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="text-sm text-muted">Cargando…</p>
      </main>
    );
  }

  if (!authed) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <form
          onSubmit={login}
          className="w-full max-w-sm rounded-xl border border-border bg-surface p-6"
        >
          <h1 className="mb-1 text-xl font-bold text-white">OutreachPersonal</h1>
          <p className="mb-4 text-sm text-muted">
            Acceso protegido. Introduce tu contraseña.
          </p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Contraseña"
            className="mb-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            autoFocus
          />
          {loginError && <p className="mb-2 text-xs text-red-400">{loginError}</p>}
          <button
            type="submit"
            className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-black hover:bg-primary-hover"
          >
            Entrar
          </button>
        </form>
      </main>
    );
  }

  const TABS: { key: Tab; label: string }[] = [
    { key: "pipeline", label: "Pipeline" },
    { key: "review", label: "Revisión de correos" },
    { key: "metrics", label: "Envíos y respuestas" },
  ];

  return (
    <main className="min-h-screen">
      <nav className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl gap-1 px-4">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "border-b-2 px-4 py-3 text-sm font-medium transition",
                tab === t.key
                  ? "border-primary text-zinc-100"
                  : "border-transparent text-muted hover:text-zinc-300"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      {tab === "pipeline" && (
        <PipelineTab
          onEmailsReady={(n) => {
            setReviewKey((k) => k + 1);
            if (n > 0) setTab("review");
          }}
        />
      )}
      {tab === "review" && <ReviewTab refreshKey={reviewKey} />}
      {tab === "metrics" && <MetricsTab />}
    </main>
  );
}
