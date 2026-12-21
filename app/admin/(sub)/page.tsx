"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import BookingOverview from "./BookingOverview";

type QueueEntry = { label: string; detail?: string; href: string };
type QueueGroup = {
  key: string;
  title: string;
  count: number;
  tone: "urgent" | "review" | "info";
  href: string;
  action: string;
  entries: QueueEntry[];
  failed?: boolean;
};
type Summary = { bookingsWeek: number; seatsWeek: number; feesWeek: number; tripsNextWeek: number; seatsSoldNextWeek: number };

const TONE = {
  urgent: { dot: "bg-red-600", label: "Needs someone now" },
  review: { dot: "bg-orange", label: "To review" },
  info: { dot: "bg-blue-600", label: "Coming up" },
} as const;

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Group({ group }: { group: QueueGroup }) {
  const tone = TONE[group.tone];
  return (
    <li className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${group.failed ? "bg-slate-400" : tone.dot}`} aria-hidden />
          <h2 className="text-[15px] font-semibold text-slate-900">{group.title}</h2>
        </div>
        <Link href={group.href} className="inline-flex min-h-10 items-center rounded-xl border border-slate-300 px-3 text-sm font-semibold text-navy hover:border-navy/40">
          {group.action}
        </Link>
      </div>
      {group.entries.length > 0 && (
        <ul className="border-t border-slate-100">
          {group.entries.map((entry, i) => (
            <li key={`${entry.href}-${i}`}>
              <Link href={entry.href} className="flex flex-col gap-0.5 px-4 py-2.5 text-sm hover:bg-slate-50 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3 sm:px-5">
                <span className="min-w-0 truncate text-slate-800">{entry.label}</span>
                {entry.detail && <span className="text-xs text-slate-500 sm:shrink-0">{entry.detail}</span>}
              </Link>
            </li>
          ))}
          {group.count > group.entries.length && (
            <li className="px-4 py-2 text-xs text-slate-500 sm:px-5">and {group.count - group.entries.length} more</li>
          )}
        </ul>
      )}
    </li>
  );
}

/**
 * Admin home: the work queue. Everything waiting, most pressing first, each
 * line opening the screen where it's handled, with this week's figures on
 * top. Refreshes every 30 seconds. University admins keep their booking
 * figures dashboard.
 */
export default function AdminHomePage() {
  const [groups, setGroups] = useState<QueueGroup[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [mode, setMode] = useState<"queue" | "overview" | null>(null);
  const [error, setError] = useState("");
  const [showFigures, setShowFigures] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await authFetch("/api/admin/work-queue", { cache: "no-store" });
      if (response.status === 403) {
        setMode("overview");
        return;
      }
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Couldn't load the work queue");
        return;
      }
      setMode("queue");
      setGroups(result.groups);
      setSummary(result.summary);
      setCheckedAt(result.checkedAt);
      setError("");
    } catch {
      setError("Couldn't reach the server. Retrying…");
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [load]);

  if (mode === "overview") return <BookingOverview />;

  const total = (groups ?? []).filter((g) => !g.failed).reduce((a, g) => a + g.count, 0);
  const urgent = (groups ?? []).filter((g) => g.tone === "urgent" && !g.failed).reduce((a, g) => a + g.count, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Today</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Work queue</h1>
          <p className="mt-1 text-sm text-slate-600">
            {groups === null
              ? "Checking what's waiting…"
              : total === 0
                ? "Nothing waiting. New items appear here on their own."
                : `${total} ${total === 1 ? "thing" : "things"} waiting${urgent ? `, ${urgent} with a person waiting on you` : ""}.`}
          </p>
        </div>
        {checkedAt && (
          <p className="text-xs text-slate-500">
            Checked {new Date(checkedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" })}, updates every 30 seconds
          </p>
        )}
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Bookings, last 7 days" value={String(summary.bookingsWeek)} hint={`${summary.seatsWeek} ${summary.seatsWeek === 1 ? "seat" : "seats"}`} />
          <Stat label="Booking fees paid, last 7 days" value={formatMwk(summary.feesWeek)} />
          <Stat label="Trips on sale, next 7 days" value={String(summary.tripsNextWeek)} />
          <Stat label="Seats sold on those trips" value={String(summary.seatsSoldNextWeek)} />
        </div>
      )}

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      {groups === null ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading…</p>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-base font-semibold text-slate-900">All clear</p>
          <p className="mt-1 text-sm text-slate-600">No chats, messages, reviews or unpaid trips waiting.</p>
        </div>
      ) : (
        (["urgent", "review", "info"] as const).map((tone) => {
          const list = groups.filter((g) => g.tone === tone);
          if (!list.length) return null;
          return (
            <section key={tone} aria-labelledby={`queue-${tone}`} className="space-y-3">
              <h2 id={`queue-${tone}`} className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">{TONE[tone].label}</h2>
              <ul className="space-y-3">{list.map((g) => <Group key={g.key} group={g} />)}</ul>
            </section>
          );
        })
      )}

      <section className="rounded-2xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setShowFigures((v) => !v)}
          aria-expanded={showFigures}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold text-slate-900"
        >
          All booking and payment figures
          <span className="text-slate-500">{showFigures ? "Hide" : "Show"}</span>
        </button>
        {showFigures && (
          <div className="border-t border-slate-100 p-4 sm:p-5">
            <BookingOverview embedded />
          </div>
        )}
      </section>
    </div>
  );
}
