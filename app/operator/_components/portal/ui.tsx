import type { ReactNode } from "react";

// Shared building blocks for the operator portal, so every tab uses the
// same cards, buttons and status pills (redesign: navy #0D2655, orange
// #F56600 with navy text, white cards on a light grey page).

export const buttonPrimary =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy-midnight disabled:cursor-not-allowed disabled:opacity-60";
export const buttonSecondary =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60";
export const buttonDanger =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60";
export const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15";
export const labelClass = "mb-1.5 block text-sm font-semibold text-slate-700";

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const PILL_TONES = {
  green: "bg-green-50 text-green-800",
  blue: "bg-blue-50 text-blue-800",
  orange: "bg-orange-50 text-orange-800",
  grey: "bg-slate-100 text-slate-700",
  red: "bg-red-50 text-red-800",
} as const;

export function Pill({ tone, children }: { tone: keyof typeof PILL_TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${PILL_TONES[tone]}`}>{children}</span>;
}

export function Notice({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const styles = {
    error: "border-red-200 bg-red-50 text-red-800",
    success: "border-green-200 bg-green-50 text-green-800",
    info: "border-blue-200 bg-blue-50 text-blue-900",
  }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </p>
  );
}

export function PageHeading({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600 sm:text-[15px]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** How a route's review state reads to the operator. */
export function routeStatus(route: { live: boolean; reviewStatus: string; pendingFare: number | null; pendingStops?: unknown }): { label: string; tone: keyof typeof PILL_TONES } {
  if (route.reviewStatus === "changes_requested") return { label: "To fix", tone: "orange" };
  if (route.reviewStatus === "submitted") return { label: "In review", tone: "blue" };
  if (route.reviewStatus === "draft") return { label: "Draft", tone: "grey" };
  if (route.live && route.pendingStops) return { label: "Live · new stops in review", tone: "green" };
  if (route.live && route.pendingFare !== null) return { label: "Live · new fare in review", tone: "green" };
  if (route.live) return { label: "Live", tone: "green" };
  return { label: "Approved, not on sale", tone: "grey" };
}
