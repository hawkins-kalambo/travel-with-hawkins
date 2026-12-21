"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authFetch } from "@/lib/auth";
import { buttonPrimary, inputClass, Notice, Pill } from "@/app/operator/_components/portal/ui";
import AddOperatorForm from "./AddOperatorForm";

type OperatorRow = {
  id: string;
  display_name: string;
  legal_name: string | null;
  is_individual: boolean | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  application_status: string;
  status: string;
  created_at: string;
  logo_status: string | null;
  logoUrl: string | null;
  show_on_homepage: boolean | null;
  services: { type: string; status: string }[];
  busesActive: number;
  routesLive: number;
  waiting: number;
};
type Filter = "review" | "active" | "paused" | "all";

const SERVICE = { intercity: "Bus", taxi: "Airport & taxi", car_hire: "Car hire" } as Record<string, string>;
const REVIEW = new Set(["submitted", "under_review", "changes_required"]);

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

function inFilter(o: OperatorRow, filter: Filter): boolean {
  if (filter === "review") return REVIEW.has(o.application_status) || o.waiting > 0;
  if (filter === "active") return o.status === "active";
  if (filter === "paused") return o.status === "paused" || o.status === "suspended";
  return true;
}

function statusPill(o: OperatorRow) {
  if (REVIEW.has(o.application_status)) {
    return <Pill tone="orange">{o.application_status === "changes_required" ? "Waiting on changes" : "Application to review"}</Pill>;
  }
  if (o.application_status === "rejected") return <Pill tone="red">Refused</Pill>;
  const tone = o.status === "active" ? "green" : o.status === "suspended" || o.status === "closed" ? "red" : o.status === "paused" ? "orange" : "grey";
  return <Pill tone={tone}>{o.status === "active" ? "Active" : o.status.charAt(0).toUpperCase() + o.status.slice(1)}</Pill>;
}

/**
 * Admin: every operator, sorted into what needs review, active, and paused
 * or suspended. Each row opens the operator's own page, where applications,
 * buses, documents and the home page listing are handled.
 */
export default function AdminOperatorsPage() {
  const router = useRouter();
  const [operators, setOperators] = useState<OperatorRow[] | null>(null);
  const [filter, setFilter] = useState<Filter>("review");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/admin/operators")).json();
      if (result.success) {
        setOperators(result.operators);
        setError("");
      } else setError(result.error || "Couldn't load operators");
    } catch {
      setError("Couldn't reach the server.");
    }
  }, []);

  useEffect(() => {
    // Old links (?operator=<id>) go straight to that operator's page.
    const requested = new URLSearchParams(window.location.search).get("operator");
    if (requested) {
      router.replace(`/admin/operators/${requested}`);
      return;
    }
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load, router]);

  // Open on "Needs review" only when something needs it.
  useEffect(() => {
    if (!operators) return;
    const id = window.setTimeout(() => {
      setFilter((current) => (current === "review" && !operators.some((o) => inFilter(o, "review")) ? "active" : current));
    }, 0);
    return () => window.clearTimeout(id);
  }, [operators]);

  const counts = useMemo(() => {
    const list = operators ?? [];
    return { review: list.filter((o) => inFilter(o, "review")).length, active: list.filter((o) => inFilter(o, "active")).length, paused: list.filter((o) => inFilter(o, "paused")).length, all: list.length };
  }, [operators]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (operators ?? []).filter((o) => inFilter(o, filter) && (!q || [o.display_name, o.legal_name, o.contact_name, o.contact_phone, o.contact_email].some((v) => v?.toLowerCase().includes(q))));
  }, [operators, filter, search]);

  const onHome = (operators ?? []).filter((o) => o.show_on_homepage).length;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Operators</h1>
          <p className="mt-1 text-sm text-slate-600">
            Bus companies and transport partners.{" "}
            {operators && `${counts.active} active${onHome ? `, ${onHome} on the home page` : ""}.`}
          </p>
        </div>
        <button type="button" onClick={() => setAdding((v) => !v)} className={buttonPrimary}>
          {adding ? "Close" : "Add operator"}
        </button>
      </div>

      {adding && (
        <AddOperatorForm
          onCreated={() => void load()}
          onClose={() => setAdding(false)}
        />
      )}

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Show">
          {([["review", "Needs review"], ["active", "Active"], ["paused", "Paused or suspended"], ["all", "All"]] as [Filter, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${filter === key ? "bg-navy text-white" : "text-slate-600 hover:bg-white"}`}
            >
              {label}
              <span className={`rounded-full px-1.5 text-xs ${filter === key ? "bg-white/20" : key === "review" && counts.review ? "bg-orange text-navy" : "bg-slate-200"}`}>{counts[key]}</span>
            </button>
          ))}
        </div>
        <input className={`${inputClass} sm:max-w-xs`} placeholder="Search name, contact or phone" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search operators" />
      </div>

      {operators === null ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          {filter === "review" ? "Nothing to review. New applications, buses, routes and documents will show here." : "No operators here."}
        </p>
      ) : (
        <ul className="space-y-3">
          {visible.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/operators/${o.id}`} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-navy/30 hover:shadow-sm sm:flex-row sm:items-center sm:p-5">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  {o.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
                    <img src={o.logoUrl} alt="" className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1" />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-base font-bold text-slate-600" aria-hidden>{initials(o.display_name)}</span>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-slate-900">{o.display_name}</h2>
                      {statusPill(o)}
                      {o.show_on_homepage && <Pill tone="blue">On home page</Pill>}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-slate-600">{[o.contact_name, o.contact_phone].filter(Boolean).join(" · ") || o.contact_email}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {[
                        o.services.map((s) => `${SERVICE[s.type] ?? s.type}${s.status === "approved" ? "" : ` (${s.status})`}`).join(", ") || "No services yet",
                        `${o.busesActive} ${o.busesActive === 1 ? "bus" : "buses"}`,
                        `${o.routesLive} ${o.routesLive === 1 ? "route" : "routes"} on sale`,
                      ].join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end">
                  {o.waiting > 0 && <span className="text-sm font-semibold text-orange-text">{o.waiting} to review</span>}
                  <span className="text-sm font-semibold text-navy">Open →</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
