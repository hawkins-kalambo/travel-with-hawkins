"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import ReviewsView, { type Review, type ReviewSummary } from "@/app/operator/_components/portal/ReviewsView";
import { Card, Notice } from "@/app/operator/_components/portal/ui";

/** Admin: every review of this operator, with hide/show for abusive or off-topic ones. */
export default function ReviewsTab({ operatorId }: { operatorId: string }) {
  const [data, setData] = useState<{ summary: ReviewSummary | null; reviews: Review[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`/api/admin/reviews?operatorId=${encodeURIComponent(operatorId)}`);
      const result = await res.json();
      if (result?.success) setData({ summary: result.summary, reviews: result.reviews ?? [] });
      else setError(result?.error || "Couldn't load reviews");
    } catch {
      setError("Couldn't reach the server.");
    }
  }, [operatorId]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const change = async (review: Review, status: "hidden" | "published") => {
    let reason = "";
    if (status === "hidden") {
      reason = window.prompt("Why hide this review? (for example: abusive words, a phone number, not about the trip)")?.trim() ?? "";
      if (reason.length < 3) return;
    }
    setBusy(review.id);
    setError("");
    try {
      const res = await authFetch(`/api/admin/reviews/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason }),
      });
      const result = await res.json();
      if (!result?.success) setError(result?.error || "Couldn't update the review");
      await load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Traveller ratings">
      {error && <div className="mb-3"><Notice tone="error">{error}</Notice></div>}
      {!data ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <ReviewsView
          summary={data.summary}
          reviews={data.reviews}
          empty="No ratings yet. Travellers get a rating link by SMS the day after their trip."
          renderAction={(review) => (
            <button
              type="button"
              disabled={busy === review.id}
              onClick={() => change(review, review.status === "hidden" ? "published" : "hidden")}
              className="text-xs font-semibold text-navy underline-offset-2 hover:underline disabled:opacity-50"
            >
              {review.status === "hidden" ? "Show again" : "Hide"}
            </button>
          )}
        />
      )}
    </Card>
  );
}
