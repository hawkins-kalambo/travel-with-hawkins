"use client";

import { useEffect, useState } from "react";
import type { BoardNumbers } from "@/lib/boardNumbers";

export type NumbersState = { status: "loading" } | { status: "error"; error: string } | { status: "waiting"; startsOn: string } | { status: "ready"; numbers: BoardNumbers };

/** The totals for a month. Without a month: the current one. */
export function useNumbers(month?: string, span = 1): NumbersState {
  const key = `${month ?? ""}|${span}`;
  const [answer, setAnswer] = useState<{ key: string; state: NumbersState } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/board/numbers?${new URLSearchParams({ span: String(span), ...(month ? { month } : {}) })}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data): NumbersState => {
        if (!data?.success) return { status: "error", error: String(data?.error ?? "We could not load the numbers.") };
        return data.numbers ? { status: "ready", numbers: data.numbers } : { status: "waiting", startsOn: data.startsOn };
      })
      .catch((): NumbersState => ({ status: "error", error: "We could not load the numbers. Check your connection." }))
      .then((state) => !cancelled && setAnswer({ key, state }));
    return () => {
      cancelled = true;
    };
  }, [key, month, span]);
  return answer?.key === key ? answer.state : { status: "loading" };
}
