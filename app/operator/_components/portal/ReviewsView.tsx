"use client";

import { Pill } from "./ui";

export type ReviewSummary = { average: number; count: number; stars: [number, number, number, number, number] };
export type Review = {
  id: string;
  rating: number;
  comment: string | null;
  name: string | null;
  trip: string | null;
  travelDate: string | null;
  createdAt: string;
  status?: string;
  hiddenReason?: string | null;
};

function Stars({ rating, size = "h-4 w-4" }: { rating: number; size?: string }) {
  return (
    <span className="inline-flex" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 20 20" className={`${size} ${n <= Math.round(rating) ? "text-amber-500" : "text-slate-300"}`} fill="currentColor" aria-hidden="true">
          <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
        </svg>
      ))}
    </span>
  );
}

const day = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

/**
 * Star summary and comments from travellers. The operator portal and the
 * admin's page for an operator both use it; the admin also gets a
 * hide/show button per review (renderAction).
 */
export default function ReviewsView({
  summary,
  reviews,
  showsFrom = 3,
  empty,
  renderAction,
}: {
  summary: ReviewSummary | null;
  reviews: Review[];
  showsFrom?: number;
  empty: string;
  renderAction?: (review: Review) => React.ReactNode;
}) {
  if (!summary && reviews.length === 0) return <p className="text-sm text-slate-600">{empty}</p>;

  return (
    <div className="space-y-5">
      {summary && (
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-4xl font-bold text-navy">{summary.average.toFixed(1)}</p>
            <Stars rating={summary.average} />
            <p className="mt-1 text-sm text-slate-600">
              {summary.count} rating{summary.count === 1 ? "" : "s"}
            </p>
          </div>
          <ul className="min-w-[12rem] flex-1 space-y-1" aria-label="Ratings by stars">
            {[5, 4, 3, 2, 1].map((n) => {
              const count = summary.stars[n - 1];
              const share = summary.count ? count / summary.count : 0;
              return (
                <li key={n} className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="w-3 text-right">{n}</span>
                  <span className="h-2 flex-1 rounded-full bg-slate-100">
                    <span className="block h-2 rounded-full bg-amber-500" style={{ width: `${share * 100}%` }} />
                  </span>
                  <span className="w-6 text-right">{count}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {summary && summary.count < showsFrom && (
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Travellers see your stars when you book a bus once you have {showsFrom} ratings.
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {reviews.map((review) => (
          <li key={review.id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars rating={review.rating} />
              <span className="text-sm font-semibold text-slate-900">{review.name || "Traveller"}</span>
              <span className="text-xs text-slate-500">{[review.trip, day(review.travelDate)].filter(Boolean).join(" · ")}</span>
              {review.status === "hidden" && <Pill tone="grey">Hidden</Pill>}
              {renderAction && <span className="ml-auto">{renderAction(review)}</span>}
            </div>
            {review.comment && <p className="mt-1 text-sm text-slate-700">{review.comment}</p>}
            {review.status === "hidden" && review.hiddenReason && <p className="mt-1 text-xs text-slate-500">Hidden: {review.hiddenReason}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
