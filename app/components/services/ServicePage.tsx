import type { ReactNode } from "react";
import Link from "next/link";
import { IconChevronRight } from "../Icon";
import HelpAnswers from "../help/HelpAnswers";
import { helpAnswers } from "@/lib/helpAnswers";
import styles from "./services.module.css";

// Shared layout pieces for the service pages (/car-hire, /airport-taxi,
// /tours and /request/<service>).

/** The scene at the top. `picture` is one of our own moving drawings in public/scene. */
export function ServiceHero({ title, subtitle, picture }: { title: string; subtitle: string; picture: string }) {
  return (
    <section className={styles.hero}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small animated drawing; next/image would flatten it */}
      <img key={picture} src={picture} alt="" className={styles.picture} width={560} height={400} />
      <div className="relative mx-auto max-w-6xl px-4 pt-6 sm:px-8 lg:pt-24">
        <h1 className="max-w-[12ch] text-[32px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:max-w-none sm:text-[42px] lg:max-w-[11ch] lg:text-[60px]">{title}</h1>
        <p className="mt-2 max-w-[30ch] text-base font-medium leading-snug text-white sm:max-w-none sm:text-lg lg:mt-4 lg:max-w-[28ch] lg:text-xl">{subtitle}</p>
      </div>
    </section>
  );
}

export function ServiceSection({ id, title, intro, children }: { id?: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy lg:text-[30px]">{title}</h2>
      {intro && <p className="mt-1 text-base leading-snug text-slate-text">{intro}</p>}
      <div className="mt-4 lg:mt-6">{children}</div>
    </section>
  );
}

/** What happens after the request, as stops along a road. */
export function NextSteps({ steps }: { steps: [string, string][] }) {
  return (
    <ServiceSection title="What happens next">
      <ol className="grid gap-0 md:grid-cols-3">
        {steps.map(([title, text], index) => (
          <li key={title} className="relative pb-6 pl-11 last:pb-0 md:pb-0 md:pl-0 md:pr-8 md:pt-11">
            {index < steps.length - 1 && <span aria-hidden="true" className="absolute left-[13px] top-7 h-full w-[3px] bg-[repeating-linear-gradient(#f56600_0_10px,transparent_10px_18px)] md:left-7 md:top-[13px] md:h-[3px] md:w-full md:bg-[repeating-linear-gradient(90deg,#f56600_0_14px,transparent_14px_26px)]" />}
            <span aria-hidden="true" className="absolute left-0 top-0 grid h-[29px] w-[29px] place-items-center rounded-full border-[3px] border-orange bg-white text-sm font-extrabold text-navy">{index + 1}</span>
            <h3 className="text-lg font-extrabold leading-tight text-navy-midnight">{title}</h3>
            <p className="mt-1 text-base leading-relaxed text-[#43566a]">{text}</p>
          </li>
        ))}
      </ol>
    </ServiceSection>
  );
}

/** The answers people need most on this page, from the Help Centre. */
export function ServiceQuestions({ ids }: { ids: string[] }) {
  return (
    <ServiceSection title="Good to know">
      <HelpAnswers answers={ids.flatMap((id) => helpAnswers.find((answer) => answer.id === id) ?? [])} />
      <Link href="/help" className="mt-3 inline-flex min-h-11 items-center gap-1 text-base font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">All answers in the Help Centre<IconChevronRight className="h-4 w-4" /></Link>
    </ServiceSection>
  );
}
