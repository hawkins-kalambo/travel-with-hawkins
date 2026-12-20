import type { ReactNode } from "react";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import { IconCheck, IconWhatsApp } from "../Icon";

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

/** Shown when partners haven't listed anything yet: a request by WhatsApp. */
export function RequestCard({ title, text, message, button, icon }: { title: string; text: string; message: string; button: string; icon?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      {icon && <span className="grid h-12 w-12 place-items-center rounded-xl bg-sky-50 text-navy">{icon}</span>}
      <h3 className={`${icon ? "mt-4 " : ""}text-lg font-bold text-slate-900`}>{title}</h3>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-text">{text}</p>
      <a
        href={buildWhatsAppLink(message)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-orange px-5 text-sm font-bold text-navy transition hover:bg-orange-bright"
      >
        <IconWhatsApp className="h-4 w-4" />
        {button}
      </a>
    </div>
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
