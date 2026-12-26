"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { Panel, Waiting } from "./look";
import ReviewsView, { type Review, type ReviewSummary } from "./ReviewsView";

/** What travellers said, from the rating SMS sent the day after each trip. */
export default function ReviewsCard() {
  const [data, setData] = useState<{ summary: ReviewSummary | null; reviews: Review[]; showsFrom: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authFetch("/api/operators/reviews")
      .then((res) => res.json())
      .then((result) => {
        if (cancelled) return;
        if (result?.success) setData({ summary: result.summary, reviews: result.reviews ?? [], showsFrom: result.showsFrom ?? 3 });
        else setFailed(true);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Panel title="What travellers say">
      <div className="mt-3">
        {failed ? (
          <p className="text-[15px] text-slate-text">We could not load your ratings. Try again later.</p>
        ) : !data ? (
          <Waiting />
        ) : (
          <ReviewsView
            summary={data.summary}
            reviews={data.reviews}
            showsFrom={data.showsFrom}
            empty="No ratings yet. The day after each trip, we text your passengers a link to rate it. Their stars and words show here."
          />
        )}
      </div>
    </Panel>
  );
}
