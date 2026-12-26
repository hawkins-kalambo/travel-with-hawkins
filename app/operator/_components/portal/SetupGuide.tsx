"use client";

import { useState } from "react";
import { Check, ChevronDown, Clock3 } from "lucide-react";
import { primaryButton } from "@/app/components/booking/styles";
import { setPortalIntent } from "./intent";
import { Panel, Tag } from "./look";
import type { Step } from "./setupSteps";
import type { PortalTab } from "./types";

/**
 * From an approved company to a bus on sale: what is done, what waits on
 * Travel with Hawkins, and how to do the next step, with a button that opens
 * the right page (and, for routes and seats, the right form).
 */
export default function SetupGuide({ steps, onGo }: { steps: Step[]; onGo: (tab: PortalTab) => void }) {
  const current = steps.find((step) => !step.done && !step.waiting && step.available !== false)?.key ?? null;
  const [opened, setOpened] = useState<string | null>(null);
  const expanded = opened ?? current;
  const done = steps.filter((step) => step.done).length;

  const go = (step: Step) => {
    if (step.intent) setPortalIntent(step.intent);
    if (step.tab) onGo(step.tab);
  };

  return (
    <Panel title="Get your bus on sale" action={<span className="text-[15px] font-bold text-slate-text">{done} of {steps.length} done</span>}>
      <ol className="mt-4">
        {steps.map((step, index) => {
          const last = index === steps.length - 1;
          const howTo = !step.done && step.howTo?.length ? step.howTo : null;
          const open = Boolean(howTo) && expanded === step.key;
          return (
            <li key={step.key} className="relative flex gap-3.5 pb-5 last:pb-0">
              {!last && <span aria-hidden="true" className={`absolute bottom-0 left-[15px] top-8 w-0.5 ${step.done ? "bg-[#168c4b]" : "bg-[#d3dcea]"}`} />}
              <span aria-hidden="true" className={`relative grid h-8 w-8 flex-none place-items-center rounded-full text-[15px] font-extrabold ${step.done ? "bg-[#168c4b] text-white" : step.key === current ? "bg-orange text-navy-midnight" : step.waiting ? "bg-[#e4ecf7] text-navy" : "border-2 border-[#b9c5d8] text-slate-text"}`}>
                {step.done ? <Check size={18} strokeWidth={3} /> : step.waiting ? <Clock3 size={17} /> : index + 1}
              </span>
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className={`text-base leading-snug ${step.done ? "text-slate-text" : "font-bold"}`}>{step.text}{step.done && <span className="sr-only"> (done)</span>}</p>
                  {step.waiting && <Tag>We are checking</Tag>}
                </div>
                {!step.done && step.todo && <p className="mt-0.5 text-[15px] leading-relaxed text-slate-text">{step.todo}</p>}
                {howTo && !open && (
                  <button type="button" onClick={() => setOpened(step.key)} aria-expanded={false} className="inline-flex min-h-11 items-center gap-1 text-[15px] font-bold text-navy">
                    How to do it <ChevronDown size={18} aria-hidden="true" />
                  </button>
                )}
                {open && (
                  <div className="mt-2">
                    <ol className="list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-[#27394d] marker:font-bold marker:text-orange-text">
                      {howTo!.map((line) => <li key={line} className="pl-1">{line}</li>)}
                    </ol>
                    {step.tab && step.action && <button type="button" onClick={() => go(step)} disabled={step.available === false} className={`${primaryButton} mt-4`}>{step.action}</button>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
