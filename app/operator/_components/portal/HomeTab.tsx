"use client";

import type { Overview, PortalTab } from "./types";
import { buttonPrimary, buttonSecondary, Card, PageHeading } from "./ui";
import ReviewsCard from "./ReviewsCard";
import SetupGuide from "./SetupGuide";

function shortDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export { setupSteps, type Step } from "./setupSteps";
import { setupSteps } from "./setupSteps";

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
  const next = steps.find((s) => !s.done && !s.waiting && s.available !== false) ?? steps.find((s) => !s.done);

  return (
    <div className="space-y-5">
      <PageHeading
        title={`Welcome, ${name}`}
        subtitle={next ? (next.waiting ? `Waiting on us: ${next.text.toLowerCase()}.` : `Next step: ${next.text.toLowerCase()}.`) : "You're all set. Keep your timetable topped up."}
        actions={
          hasIntercity && (
            <>
              <button type="button" onClick={() => onGo("routes")} className={buttonSecondary}>Routes</button>
              <button type="button" onClick={() => onGo("timetable")} className={buttonPrimary}>Add trips</button>
            </>
          )
        }
      />

      <SetupGuide steps={steps} onGo={onGo} />

      <div className="grid gap-5 lg:grid-cols-2">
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

        {hasIntercity && <ReviewsCard />}
      </div>
    </div>
  );
}
