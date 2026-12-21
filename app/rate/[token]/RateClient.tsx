"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Trip = { operatorName: string | null; label: string | null; travelDate: string | null; firstName: string };
type Loaded = { trip: Trip; rated: { rating: number; comment: string | null } | null; canRate: boolean; reason: string | null };

const WORDS = ["", "Very poor", "Poor", "Okay", "Good", "Excellent"];

function tripDate(date: string | null) {
  if (!date) return "";
  return new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function Star({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={`h-10 w-10 ${filled ? "text-amber-500" : "text-slate-300"}`} fill="currentColor" aria-hidden="true">
      <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
    </svg>
  );
}

export default function RateClient({ token }: { token: string }) {
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: Loaded }>({ status: "loading" });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/reviews/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((result) => {
        if (cancelled) return;
        if (!result?.success) setState({ status: "error", message: String(result?.error || "This link isn't valid.") });
        else setState({ status: "ready", data: result });
      })
      .catch(() => !cancelled && setState({ status: "error", message: "Couldn't load your trip. Check your connection and try again." }));
    return () => {
      cancelled = true;
    };
  }, [token]);

  const submit = async () => {
    if (!rating || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment }),
      });
      const result = await res.json();
      if (result?.success) setDone(true);
      else setError(String(result?.error || "Couldn't save your rating."));
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto min-h-[60vh] w-full max-w-lg px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {state.status === "loading" && <p className="text-sm text-slate-500">Loading your trip…</p>}

        {state.status === "error" && (
          <>
            <h1 className="text-xl font-bold text-navy">This link isn&apos;t working</h1>
            <p className="mt-2 text-sm text-slate-600">{state.message}</p>
            <Link href="/" className="mt-5 inline-block font-semibold text-navy underline">Go to Travel With Hawkins</Link>
          </>
        )}

        {state.status === "ready" && (done || state.data.rated) && (
          <>
            <h1 className="text-xl font-bold text-navy">Thank you{state.data.trip.firstName ? `, ${state.data.trip.firstName}` : ""}!</h1>
            <p className="mt-2 text-sm text-slate-600">
              Your rating helps other travellers choose, and helps {state.data.trip.operatorName ?? "the bus company"} improve.
            </p>
            <div className="mt-4 flex" aria-label={`${done ? rating : state.data.rated?.rating} out of 5 stars`}>
              {[1, 2, 3, 4, 5].map((n) => <Star key={n} filled={n <= (done ? rating : state.data.rated?.rating ?? 0)} />)}
            </div>
            <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-navy px-5 text-sm font-semibold text-white">Book your next trip</Link>
          </>
        )}

        {state.status === "ready" && !done && !state.data.rated && (
          <>
            <h1 className="text-xl font-bold text-navy">How was your trip{state.data.trip.firstName ? `, ${state.data.trip.firstName}` : ""}?</h1>
            <p className="mt-1 text-sm text-slate-600">
              {[state.data.trip.operatorName, state.data.trip.label, tripDate(state.data.trip.travelDate)].filter(Boolean).join(" · ")}
            </p>
            {!state.data.canRate ? (
              <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{state.data.reason}</p>
            ) : (
              <>
                <fieldset className="mt-5">
                  <legend className="text-sm font-semibold text-slate-700">Rate {state.data.trip.operatorName ?? "the bus company"}</legend>
                  <div className="mt-2 flex">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} star${n === 1 ? "" : "s"}: ${WORDS[n]}`} aria-pressed={rating === n} className="rounded-lg p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy">
                        <Star filled={n <= rating} />
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 h-5 text-sm font-semibold text-slate-700" aria-live="polite">{WORDS[rating]}</p>
                </fieldset>
                <label className="mt-4 block text-sm font-semibold text-slate-700" htmlFor="review-comment">
                  Anything to add? <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <textarea
                  id="review-comment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value.slice(0, 500))}
                  rows={4}
                  placeholder="Was the bus on time, clean, safe? How was the driver?"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
                />
                <p className="mt-1 text-right text-xs text-slate-500">{comment.length}/500</p>
                {error && <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <button type="button" onClick={submit} disabled={!rating || saving} className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-navy px-5 text-sm font-semibold text-white disabled:opacity-50">
                  {saving ? "Sending…" : "Send rating"}
                </button>
                <p className="mt-3 text-xs text-slate-500">The bus company sees your first name and comment. Other travellers see only the stars.</p>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
