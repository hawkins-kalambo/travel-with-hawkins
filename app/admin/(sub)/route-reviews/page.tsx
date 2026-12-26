"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { formatDuration } from "@/lib/routeStops";
import type { OperatorRoute } from "@/app/operator/_components/portal/types";
import { buttonPrimary, buttonSecondary, inputClass, Notice, Pill } from "@/app/operator/_components/portal/ui";

type Review = OperatorRoute & { operator: { id: string; name: string } | null; kind: "route" | "stops" | "fare" };

function when(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" });
}

function ReviewCard({ review, onDone }: { review: Review; onDone: (message: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"approve" | "changes" | null>(null);
  const [error, setError] = useState("");
  // On a live route, what the operator asks for is in pendingStops.
  const asked = review.kind === "stops" && review.pendingStops ? review.pendingStops : { fare: review.fare, arrivalMinutes: review.arrivalMinutes, stops: review.stops };
  const label = `${review.origin} → ${review.destination}`;

  const decide = async (decision: "approve" | "changes") => {
    setBusy(decision);
    setError("");
    try {
      const response = await authFetch("/api/admin/route-reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routeId: review.id, decision, note }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Couldn't save the decision");
        return;
      }
      onDone(
        decision === "approve"
          ? review.kind === "fare"
            ? `New fare approved for ${label}.`
            : review.kind === "stops"
            ? `New stops and prices for ${label} are on sale.`
            : `${label} approved and on sale. The operator can now add trips.`
          : `Sent back to ${review.operator?.name ?? "the operator"} with your note.`
      );
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{review.operator?.name ?? "Unknown operator"}</p>
          <h2 className="mt-1 text-base font-semibold text-slate-900">{label}</h2>
          <p className="mt-1 text-sm text-slate-600">Sent {when(review.submittedAt)}</p>
        </div>
        <Pill tone={review.kind === "route" ? "blue" : "orange"}>{review.kind === "fare" ? "Fare change" : review.kind === "stops" ? "New stops and prices" : "New or changed route"}</Pill>
      </div>

      {review.kind === "fare" ? (
        <p className="mt-4 text-sm text-slate-800">
          Fare per seat: <span className="text-slate-500 line-through">{formatMwk(review.fare)}</span>{" "}
          <span className="font-semibold">{formatMwk(review.pendingFare ?? 0)}</span>
          {review.pendingFare !== null && review.fare > 0 && (
            <span className="text-slate-500"> ({review.pendingFare > review.fare ? "+" : ""}{Math.round(((review.pendingFare - review.fare) / review.fare) * 100)}%)</span>
          )}
        </p>
      ) : (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-slate-500">Fare per seat</dt>
            <dd className="font-semibold text-slate-900">
              {asked.fare !== review.fare && <span className="mr-1 font-normal text-slate-500 line-through">{formatMwk(review.fare)}</span>}
              {formatMwk(asked.fare)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Journey</dt>
            <dd className="font-semibold text-slate-900">{asked.arrivalMinutes ? formatDuration(asked.arrivalMinutes) : "Not given"}</dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="text-slate-500">Stops, with the price from {review.origin}</dt>
            <dd>
              {asked.stops.length === 0 ? (
                <span className="font-semibold text-red-700">None. Ask the operator to add at least where the bus leaves from.</span>
              ) : (
                <ol className="mt-1 space-y-1">
                  {asked.stops.map((stop, i) => (
                    <li key={`${i}-${stop.label}`} className="flex gap-2 text-slate-900">
                      <span className="w-5 text-right text-slate-400">{i + 1}.</span>
                      <span className="font-semibold">{stop.label}{stop.place && stop.place !== stop.label && i > 0 ? ` (${stop.place})` : ""}</span>
                      <span className="text-slate-500">{i === 0 ? "departure" : `+${formatDuration(stop.minutesAfterStart)}`}</span>
                      {i > 0 && <span className="ml-auto whitespace-nowrap text-slate-900">{stop.fareFromStart === null ? "Pick-up only" : formatMwk(stop.fareFromStart)}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </dd>
          </div>
        </dl>
      )}

      {asking && (
        <div className="mt-4">
          <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor={`note-${review.id}`}>What should they change?</label>
          <textarea
            id={`note-${review.id}`}
            className={`${inputClass} min-h-24 py-2`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={600}
            placeholder={review.kind === "fare" ? "e.g. That's well above other operators on this route. Please keep it under MWK 50,000." : "e.g. Please add Rumphi as a stop, most passengers board there."}
          />
          <p className="mt-1 text-xs text-slate-500">The operator sees this note and gets it by email.</p>
        </div>
      )}

      {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        {asking ? (
          <>
            <button type="button" onClick={() => void decide("changes")} disabled={busy !== null || note.trim().length < 3} className={buttonPrimary}>
              {busy === "changes" ? "Sending…" : "Send back"}
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy !== null} className={buttonSecondary}>Cancel</button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void decide("approve")}
              disabled={busy !== null || (review.kind === "route" && review.stops.length === 0)}
              className={buttonPrimary}
            >
              {busy === "approve" ? "Approving…" : review.kind === "fare" ? "Approve new fare" : review.kind === "stops" ? "Approve stops and prices" : "Approve and put on sale"}
            </button>
            <button type="button" onClick={() => setAsking(true)} disabled={busy !== null} className={buttonSecondary}>Ask for changes</button>
          </>
        )}
      </div>
    </li>
  );
}

/**
 * Admin: the routes and fare changes operators have sent in. Approving a
 * route puts it on sale; asking for changes sends it back with a note.
 */
export default function RouteReviewsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await authFetch("/api/admin/route-reviews");
      const result = await response.json();
      if (!result.success) setError(result.error || "Couldn't load reviews");
      else {
        setReviews(result.reviews);
        setError("");
      }
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Route reviews</h1>
        <p className="mt-1 text-sm text-slate-600">New routes, stops and fare changes from operators. Approving a route puts it on sale so the operator can add trips.</p>
      </div>
      {message && <Notice tone="success">{message}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {!loaded ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Nothing waiting. New routes and fare changes from operators will show here.</div>
      ) : (
        <ul className="space-y-4">
          {reviews.map((review) => (
            <ReviewCard
              key={review.id}
              review={review}
              onDone={(text) => {
                setMessage(text);
                void load();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
