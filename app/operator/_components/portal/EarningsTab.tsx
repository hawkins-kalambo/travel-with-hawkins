"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import EarningsView, { type EarningsData } from "./EarningsView";
import { Card, Notice, PageHeading } from "./ui";

/** Operator portal: what you've earned and been paid. */
export default function EarningsTab() {
  const [data, setData] = useState<EarningsData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const id = window.setTimeout(async () => {
      try {
        const result = await (await authFetch("/api/operators/earnings")).json();
        if (result.success) setData(result);
        else setError(result.error || "Couldn't load your earnings");
      } catch {
        setError("Couldn't reach the server. Check your connection.");
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="space-y-5">
      <PageHeading title="Earnings" subtitle="What you've earned from fares paid online and in cash, and what Travel with Hawkins has paid you." />
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <Card><p className="text-sm text-slate-500">Loading…</p></Card>}
      {data && <EarningsView data={data} audience="operator" />}
    </div>
  );
}
