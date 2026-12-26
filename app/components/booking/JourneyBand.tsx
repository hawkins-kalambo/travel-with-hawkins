"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import Coach from "../home/Coach";
import { IconCheck, IconChevronRight } from "../Icon";
import styles from "./booking.module.css";

export const BOOKING_STEPS = ["Bus", "Details", "Pay", "Ticket"] as const;
export type BookingStep = 1 | 2 | 3 | 4;

const ROAD = "/scene/road.svg";

/**
 * The top of every booking page: where the traveller is on the way to their
 * ticket. The coach drives to the next stop when the step changes, and drives
 * in from the stop before when the page opens. Without a step it is only the
 * scene (Find my booking). Other areas can name their own stops.
 */
export default function JourneyBand({ step, steps = BOOKING_STEPS, stepsLabel = "Booking steps", caption, title, subtitle, back, action }: { step?: number; steps?: readonly string[]; stepsLabel?: string; caption?: string; title: string; subtitle?: ReactNode; back?: { href: string; label: string; onClick?: (event: MouseEvent<HTMLAnchorElement>) => void }; action?: ReactNode }) {
  const target = step ?? 2;
  const width = 100 / steps.length;
  const stopAt = (stop: number) => (stop - 0.5) * width;
  const [at, setAt] = useState(Math.max(1, target - 1) as number);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (at === target) return;
    const start = window.setTimeout(() => {
      setMoving(true);
      setAt(target);
    }, 120);
    return () => window.clearTimeout(start);
  }, [at, target]);
  useEffect(() => {
    if (!moving) return;
    const stop = window.setTimeout(() => setMoving(false), 1500);
    return () => window.clearTimeout(stop);
  }, [moving, at]);

  return (
    <section className={styles.band} data-step={steps === BOOKING_STEPS ? target : 2}>
      <div className="relative z-10 mx-auto flex max-w-6xl items-center gap-2 px-4 pt-4 sm:px-8 lg:pt-7">
        {back && (
          <Link href={back.href} onClick={back.onClick} aria-label={back.label} className="-ml-2 grid h-11 w-11 flex-none place-items-center rounded-full transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">
            <IconChevronRight className="h-5 w-5 rotate-180" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] lg:text-[34px]">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm leading-snug text-white/85 lg:text-base">{subtitle}</p>}
        </div>
        {action}
      </div>

      <div className={styles.scene} aria-hidden="true">
        <div className={styles.world}>
          {[0, 1, 2].map((copy) => (
            <svg key={copy} viewBox="0 0 1600 360">
              <use href={`${ROAD}#far`} fill="var(--far)" />
              <use href={`${ROAD}#lake`} fill="var(--mid)" />
              <use href={`${ROAD}#mid`} fill="var(--mid)" />
              <use href={`${ROAD}#near`} fill="var(--near)" />
            </svg>
          ))}
        </div>
        <div className={styles.tarmac} />
        <div className="absolute inset-0 mx-auto max-w-6xl">
          <div className={styles.driver} data-moving={moving} style={{ left: `${step ? stopAt(at) : 70}%` }}>
            <div>
              <Coach />
            </div>
          </div>
        </div>
      </div>

      {step && (
        <div className={styles.stops}>
          {caption && <p className="mx-auto max-w-6xl px-4 pt-2 text-[13px] leading-none text-[#c3cfe1] sm:px-8">{caption}</p>}
          <ol className={`relative mx-auto grid max-w-6xl pb-3 ${caption ? "mt-1 pt-1.5" : "pt-1.5"}`} style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label={stepsLabel}>
            <li aria-hidden="true" className={styles.track} style={{ left: `${width / 2}%`, right: `${width / 2}%` }}>
              <div className={styles.done} style={{ width: `${steps.length > 1 ? ((at - 1) / (steps.length - 1)) * 100 : 0}%` }} />
            </li>
            {steps.map((label, index) => {
              const number = index + 1;
              const done = number < step || (steps === BOOKING_STEPS && step === 4 && number === 4);
              const now = number === step;
              return (
                <li key={label} aria-current={now ? "step" : undefined} className="relative flex flex-col items-center gap-1 text-[13px] font-semibold leading-none">
                  <span className={`grid h-[18px] w-[18px] place-items-center rounded-full border-2 ${done ? "border-orange bg-orange text-navy-midnight" : now ? "border-orange bg-white" : "border-[#51658c] bg-navy-midnight"}`}>
                    {done && <IconCheck className="h-3 w-3" />}
                  </span>
                  <span className={`px-0.5 text-center ${now ? "text-white" : done ? "text-white/85" : "text-[#a9b6cc]"}`}>
                    {label}
                    {done && <span className="sr-only"> done</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
