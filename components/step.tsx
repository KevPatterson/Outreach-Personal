"use client";

import { ChevronRight, Loader2, CheckCircle2, AlertCircle, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepStatus = "pending" | "running" | "done" | "error";

interface StepProps {
  number: number;
  title: string;
  status: StepStatus;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const STATUS_LABEL: Record<StepStatus, string> = {
  pending: "Pendiente",
  running: "En curso",
  done: "Listo",
  error: "Error",
};

/** Fila del wizard: círculo numerado, título, estado, chevron y contenido expandible. */
export function Step({ number, title, status, open, onToggle, children }: StepProps) {
  return (
    <div className="rounded-xl border border-border bg-surface">
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-4 px-4 py-4 text-left"
        aria-expanded={open}
      >
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold",
            status === "done" && "border-primary bg-primary/15 text-primary",
            status === "running" && "border-primary bg-primary text-black",
            status === "error" && "border-red-500 bg-red-500/15 text-red-400",
            status === "pending" && "border-border text-muted"
          )}
        >
          {status === "running" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : status === "done" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : status === "error" ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            number
          )}
        </span>
        <span className="flex-1">
          <span className="block text-sm font-medium text-zinc-100">{title}</span>
          <span
            className={cn(
              "block text-xs",
              status === "error" ? "text-red-400" : "text-muted"
            )}
          >
            {STATUS_LABEL[status]}
          </span>
        </span>
        <ChevronRight
          className={cn("h-5 w-5 text-muted transition-transform", open && "rotate-90")}
        />
      </button>
      {open && <div className="border-t border-border px-4 py-4">{children}</div>}
    </div>
  );
}

export function StepConnector({ done }: { done: boolean }) {
  return (
    <div
      className={cn("step-connector mx-auto h-6 w-4", done && "step-connector-done")}
      aria-hidden
    />
  );
}

/** Icono de estado pequeño para listados. */
export function StatusDot({ status }: { status: StepStatus }) {
  if (status === "done") return <CheckCircle2 className="h-4 w-4 text-primary" />;
  if (status === "error") return <AlertCircle className="h-4 w-4 text-red-400" />;
  if (status === "running") return <Loader2 className="h-4 w-4 animate-spin text-primary" />;
  return <Circle className="h-4 w-4 text-muted" />;
}
