"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { primaryButton } from "@/app/components/booking/styles";
import { longDay, Panel, Say, Tag, Waiting } from "@/app/components/portal/look";
import AmbassadorAuthShell from "../_components/AmbassadorAuthShell";

type Application = { status?: string | null; created_at?: string | null; reviewed_at?: string | null; rejection_reason?: string | null; full_name?: string | null; university?: string | null; program?: string | null };
const STEPS = ["Sent", "We check", "Answer"] as const;

export default function ApplicationStatusPage() {
  const [application, setApplication] = useState<Application | null | undefined>(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    const load = async () => {
      try {
        const response = await authFetch("/api/applications", { method: "GET" });
        const body = await response.json();
        if (!response.ok) return setError(body?.error || "We could not load your application.");
        setApplication(Array.isArray(body?.applications) ? body.applications[0] ?? null : null);
      } catch {
        setError("We could not reach the server. Check your connection.");
      }
    };
    void load();
  }, []);

  const status = String(application?.status ?? "pending").toLowerCase();
  const answered = status === "approved" || status === "rejected";
  const day = (value?: string | null) => (value ? longDay(value) : "");
  return (
    <AmbassadorAuthShell title="Your application" subtitle="To be a campus ambassador" {...(application ? { step: answered ? 3 : 2, steps: STEPS } : {})}>
      <Panel>
        {error ? <Say tone="bad">{error}</Say> : application === undefined ? <Waiting /> : application === null ? (
          <>
            <h2 className="text-xl font-extrabold leading-tight text-navy">We found no application for this email</h2>
            <p className="mt-1.5 text-base leading-relaxed text-slate-text">It takes about five minutes to apply.</p>
            <Link href="/ambassador/apply" className={`${primaryButton} mt-5`}>Apply now</Link>
          </>
        ) : (
          <>
            <Tag tone={status === "approved" ? "good" : status === "rejected" ? "bad" : "wait"}>{status === "approved" ? "Approved" : status === "rejected" ? "Not this time" : "We are checking it"}</Tag>
            <h2 className="mt-3 text-xl font-extrabold leading-tight text-navy">{application.full_name}</h2>
            <p className="mt-1 text-base leading-relaxed text-slate-text">{[application.university, application.program].filter(Boolean).join(", ")}</p>
            <p className="mt-1 text-base leading-relaxed text-slate-text">Sent {day(application.created_at)}{answered && application.reviewed_at ? `, answered ${day(application.reviewed_at)}` : ""}</p>
            {status === "rejected" && application.rejection_reason && <p className="mt-4 rounded-xl bg-[#eef3fa] px-4 py-3 text-base leading-relaxed">{application.rejection_reason}</p>}
            {status === "approved" && <Link href="/ambassador/dashboard" className={`${primaryButton} mt-5`}>Open my portal</Link>}
            {status === "rejected" && <Link href="/ambassador/apply" className={`${primaryButton} mt-5`}>Apply again</Link>}
          </>
        )}
      </Panel>
    </AmbassadorAuthShell>
  );
}
