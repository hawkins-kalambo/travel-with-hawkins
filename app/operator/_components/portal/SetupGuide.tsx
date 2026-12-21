"use client";

import { useState } from "react";
import type { Step } from "./setupSteps";
import { setPortalIntent } from "./intent";
import type { PortalTab } from "./types";
import { buttonPrimary, Card } from "./ui";

/**
 * Step-by-step setup for an operator: what's done, what's waiting on Travel
 * with Hawkins, and for the next step a short how-to with a button that
 * opens the right page (and, for routes and seats, the right form).
 */
export default function SetupGuide({ steps, onGo }: { steps: Step[]; onGo: (tab: PortalTab) => void }) {
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;
  const current = steps.find((s) => !s.done && !s.waiting && s.available !== false)?.key ?? null;
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const expanded = open ?? current;

  const go = (step: Step) => {
    if (step.intent) setPortalIntent(step.intent);
    if (step.tab) onGo(step.tab);
  };

  if (allDone && !showAll) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-green-200 bg-green-50 px-5 py-4">
        <p className="text-sm font-semibold text-green-900">Setup complete. Your trips are on sale.</p>
        <button type="button" onClick={() => setShowAll(true)} className="text-sm font-semibold text-navy underline-offset-2 hover:underline">
          Show the setup guide
        </button>
      </div>
    );
  }

  return (
    <Card
      title="Setup guide"
      action={<span className={`text-sm font-semibold ${allDone ? "text-green-700" : "text-slate-600"}`}>{doneCount} of {steps.length} done</span>}
    >
      <div className="-mt-1 mb-5 h-2 rounded-full bg-slate-100" aria-hidden>
        <div className="h-2 rounded-full bg-green-600 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="space-y-2">
        {steps.map((step, index) => {
          const isOpen = expanded === step.key && !step.done && Boolean(step.howTo?.length);
          const isCurrent = current === step.key;
          return (
            <li
              key={step.key}
              className={`rounded-xl border px-4 py-3 transition ${isCurrent ? "border-orange/60 bg-orange/5" : "border-slate-200"} ${step.done ? "bg-slate-50/60" : ""}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    step.done ? "bg-green-600 text-white" : step.waiting ? "bg-blue-100 text-blue-800" : isCurrent ? "bg-orange text-white" : "border-2 border-slate-300 text-slate-500"
                  }`}
                  aria-hidden
                >
                  {step.done ? "✓" : step.waiting ? "…" : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm ${step.done ? "text-slate-600" : "font-semibold text-slate-900"}`}>
                    {step.text}
                    {step.waiting && <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">Waiting on us</span>}
                  </p>
                  {!step.done && step.todo && <p className="mt-0.5 text-sm text-slate-600">{step.todo}</p>}
                </div>
                {!step.done && step.howTo?.length && !isOpen ? (
                  <button
                    type="button"
                    onClick={() => setOpen(step.key)}
                    className="shrink-0 text-sm font-semibold text-navy underline-offset-2 hover:underline"
                    aria-expanded={false}
                  >
                    How?
                  </button>
                ) : null}
              </div>

              {isOpen && (
                <div className="mt-3 pl-10">
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700 marker:font-semibold marker:text-slate-500">
                    {step.howTo!.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ol>
                  {step.tab && step.action && (
                    <button
                      type="button"
                      onClick={() => go(step)}
                      disabled={step.available === false}
                      className={`${buttonPrimary} mt-3`}
                    >
                      {step.action}
                    </button>
                  )}
                  {step.available === false && <p className="mt-2 text-xs text-slate-500">{step.todo}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-sm text-slate-600">
        Stuck on a step? Tap <span className="font-semibold">Messages</span> and ask us. We reply in the portal and by SMS.
      </p>
    </Card>
  );
}
