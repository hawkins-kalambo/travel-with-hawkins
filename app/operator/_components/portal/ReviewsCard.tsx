"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import ReviewsView, { type Review, type ReviewSummary } from "./ReviewsView";
import { Card } from "./ui";

/** Operator Home: what travellers said, from the rating SMS sent the day after each trip. */
export default function ReviewsCard() {
  const [data, setData] = useState<{ summary: ReviewSummary | null; reviews: Review[]; showsFrom: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    authFetch("/api/operators/reviews")
      .then((res) => res.json())
      .then((result) => {
        if (!cancelled && result?.success) setData({ summary: result.summary, reviews: result.reviews ?? [], showsFrom: result.showsFrom ?? 3 });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Card title="What travellers say">
      {!data ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <ReviewsView
          summary={data.summary}
          reviews={data.reviews}
          showsFrom={data.showsFrom}
          empty="No ratings yet. The day after each trip, we text your passengers a link to rate the trip. Their stars and comments show here."
        />
      )}
    </Card>
  );
}
