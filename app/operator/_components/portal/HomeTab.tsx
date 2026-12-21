"use client";

import type { Overview, PortalTab } from "./types";
import { buttonPrimary, buttonSecondary, Card, PageHeading } from "./ui";
import ReviewsCard from "./ReviewsCard";

type Step = { done: boolean; text: string; todo?: string; tab?: PortalTab; waiting?: boolean };

function shortDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}

/** The steps from an approved company to a bus on sale, worked out from the overview. */
export function setupSteps(overview: Overview, hasIntercity: boolean): Step[] {
  const c = overview.checklist;
  const steps: Step[] = [
    c.companyApproved
      ? { done: true, text: "Company approved" }
      : { done: false, waiting: true, text: "Company approval", todo: "We're checking your application. We'll email you." },
  ];
  if (!hasIntercity) return steps;
  steps.push(
    c.serviceStatus === "approved"
      ? { done: true, text: "Bus service approved" }
      : { done: false, waiting: true, text: "Bus service approval", todo: "We're checking your bus service." }
  );
  steps.push(
    c.busesApproved > 0
      ? { done: true, text: `${plural(c.busesApproved, "bus", "buses")} approved` }
      : c.busesWaiting > 0
        ? { done: false, waiting: true, text: "Buses", todo: `${plural(c.busesWaiting, "bus", "buses")} waiting for approval`, tab: "buses" }
        : { done: false, text: "Buses", todo: "Add your bus with its seat count", tab: "buses" }
  );
  const routeBits = [
    c.routesSubmitted ? `${c.routesSubmitted} in review` : "",
    c.routesToFix ? `${c.routesToFix} to fix` : "",
    c.routesDraft ? `${plural(c.routesDraft, "draft")} not sent` : "",
  ].filter(Boolean);
  steps.push(
    c.routesLive > 0
      ? { done: true, text: `${plural(c.routesLive, "route")} on sale${routeBits.length ? ` (${routeBits.join(", ")})` : ""}` }
      : { done: false, waiting: c.routesSubmitted > 0 && !c.routesToFix, text: "Routes", todo: routeBits.length ? routeBits.join(", ") : "Add a route with its boarding points", tab: "routes" }
  );
  steps.push(
    c.upcomingTrips > 0
      ? { done: true, text: `${plural(c.upcomingTrips, "trip")} on sale` }
      : { done: false, text: "Timetable", todo: c.routesLive > 0 ? "Set the days and time your bus runs" : "After a route is on sale", tab: c.routesLive > 0 ? "timetable" : undefined }
  );
  return steps;
}

export default function HomeTab({ name, overview, hasIntercity, onGo }: { name: string; overview: Overview | null; hasIntercity: boolean; onGo: (tab: PortalTab) => void }) {
  if (!overview) {
    return (
      <div className="space-y-5">
        <PageHeading title={`Welcome, ${name}`} />
        <Card><p className="text-sm text-slate-500">Loading your setup…</p></Card>
      </div>
    );
  }

  const steps = setupSteps(overview, hasIntercity);
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  const toFix = overview.checklist.routesToFix;

  return (
    <div className="space-y-5">
      <PageHeading
        title={`Welcome, ${name}`}
        subtitle={next ? (next.waiting ? `Waiting on us: ${next.todo?.toLowerCase()}.` : `Next: ${next.todo?.toLowerCase()}.`) : "You're all set. Keep your timetable topped up."}
        actions={
          hasIntercity && (
            <>
              <button type="button" onClick={() => onGo("routes")} className={buttonSecondary}>Routes</button>
              <button type="button" onClick={() => onGo("timetable")} className={buttonPrimary}>Add trips</button>
            </>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Setup" action={<span className={`text-sm font-semibold ${doneCount === steps.length ? "text-green-700" : "text-slate-600"}`}>{doneCount} of {steps.length} done</span>}>
          <div className="mb-4 h-1.5 rounded-full bg-slate-200" aria-hidden>
            <div className="h-1.5 rounded-full bg-green-600 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ol className="space-y-3">
            {steps.map((step) => (
              <li key={step.text} className="flex items-start gap-3 text-sm">
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${step.done ? "bg-green-600 text-white" : step.waiting ? "bg-blue-100 text-blue-800" : "border-2 border-orange text-orange-text"}`}
                  aria-hidden
                >
                  {step.done ? "✓" : step.waiting ? "…" : ""}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={step.done ? "text-slate-600" : "font-semibold text-slate-900"}>{step.text}</p>
                  {!step.done && step.todo && <p className="text-slate-600">{step.todo}</p>}
                </div>
                {!step.done && step.tab && (
                  <button type="button" onClick={() => onGo(step.tab!)} className="shrink-0 text-sm font-semibold text-navy underline-offset-2 hover:underline">
                    Open
                  </button>
                )}
              </li>
            ))}
          </ol>
          {toFix > 0 && (
            <button type="button" onClick={() => onGo("routes")} className="mt-4 w-full rounded-xl bg-orange-50 px-4 py-3 text-left text-sm font-semibold text-orange-900">
              {plural(toFix, "route")} {toFix === 1 ? "needs" : "need"} a change from you →
            </button>
          )}
        </Card>

        <Card title="Next trips" action={overview.upcoming.length > 0 && <button type="button" onClick={() => onGo("bookings")} className="text-sm font-semibold text-navy hover:underline">Passenger lists</button>}>
          {overview.upcoming.length === 0 ? (
            <p className="text-sm text-slate-600">No trips on sale yet. When you add trips in Timetable, the next five show here with seats sold.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {overview.upcoming.map((trip) => {
                const share = trip.capacity > 0 ? Math.min(1, trip.seatsSold / trip.capacity) : 0;
                return (
                  <li key={trip.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-semibold text-slate-900">{trip.label}</span>
                      <span className="shrink-0 text-slate-600">{shortDate(trip.travelDate)}{trip.departureTime ? ` · ${trip.departureTime}` : ""}</span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-200" aria-hidden>
                        <div className="h-1.5 rounded-full bg-navy" style={{ width: `${share * 100}%` }} />
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-slate-600">{trip.seatsSold} of {trip.capacity} seats</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {hasIntercity && <ReviewsCard />}
    </div>
  );
}
