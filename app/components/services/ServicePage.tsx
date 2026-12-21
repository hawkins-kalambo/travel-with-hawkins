import type { ReactNode } from "react";
import { IconCheck } from "../Icon";

// Shared layout pieces for the service pages (/car-hire, /airport-taxi, /tours).

export function ServiceHero({ eyebrow, title, intro, points }: { eyebrow: string; title: string; intro: string; points: string[] }) {
  return (
    <section className="bg-navy text-white">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-14">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-orange">{eyebrow}</p>
        <h1 className="mt-2 max-w-3xl text-3xl font-black leading-tight tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-white/85">{intro}</p>
        <ul className="mt-5 flex flex-col gap-2 text-sm font-medium text-white/90 sm:flex-row sm:flex-wrap sm:gap-x-6">
          {points.map((point) => (
            <li key={point} className="flex items-center gap-2">
              <IconCheck className="h-4 w-4 shrink-0 text-orange" />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ServiceSection({ id, title, intro, children }: { id?: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-black text-slate-900 sm:text-2xl">{title}</h2>
      {intro && <p className="mt-1 text-sm text-slate-text">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function HowItWorks({ steps }: { steps: [string, string][] }) {
  return (
    <section aria-label="How it works">
      <h2 className="text-xl font-black text-slate-900 sm:text-2xl">How it works</h2>
      <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        {steps.map(([title, text], index) => (
          <li key={title} className="rounded-2xl border border-slate-200 bg-white p-5">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-orange text-sm font-black text-navy">{index + 1}</span>
            <p className="mt-3 font-bold text-slate-900">{title}</p>
            <p className="mt-1 text-sm text-slate-text">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
