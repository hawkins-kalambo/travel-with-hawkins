"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { fieldInput, fieldLabel, panel, panelTitle } from "@/app/components/booking/styles";

// The small pieces of the signed-in areas. The buttons, fields and white panels are
// the ones customers see (components/booking/styles), so the whole site reads
// as one. Small actions and pills live here.

const small = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 disabled:cursor-not-allowed disabled:opacity-60";
export const smallNavy = `${small} bg-navy text-white hover:bg-navy-midnight`;
export const smallPlain = `${small} border-[1.5px] border-[#b9c5d8] bg-white text-navy hover:border-navy`;
export const smallRed = `${small} border-[1.5px] border-red-200 bg-white text-red-700 hover:bg-red-50`;
export const textLink = "inline-flex min-h-11 items-center text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4 disabled:opacity-60";

export function Panel({ title, note, action, children, className = "" }: { title?: string; note?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={`${panel} min-w-0 ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {title && <h2 className={panelTitle}>{title}</h2>}
          {action}
        </div>
      )}
      {note && <p className="mt-1 text-[15px] leading-relaxed text-slate-text">{note}</p>}
      {children}
    </section>
  );
}

const TONES = {
  good: "bg-[#e6f4ec] text-[#0f6b38]",
  wait: "bg-orange-soft text-orange-text",
  plain: "bg-[#e4ecf7] text-navy",
  bad: "bg-red-100 text-red-800",
} as const;
export type Tone = keyof typeof TONES;

export function Tag({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-block flex-none whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-bold leading-tight ${TONES[tone]}`}>{children}</span>;
}

export function Say({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <p role={tone === "bad" ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-[15px] font-semibold leading-snug ${TONES[tone]}`}>{children}</p>;
}

export function Waiting({ children = "Loading" }: { children?: ReactNode }) {
  return <p role="status" className="py-6 text-center text-[15px] text-slate-text">{children}</p>;
}

/** Choices side by side, one of them on. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="grid gap-1 rounded-xl bg-[#e4ecf7] p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`min-h-11 rounded-[9px] px-2 text-[15px] font-bold leading-tight transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${option.value === value ? "bg-white text-navy shadow-[0_1px_4px_rgba(11,25,49,0.18)]" : "text-[#43566a] hover:text-navy"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The bus from above, driving right. Its length follows its seat count, and
 * the seats fill from the front: green once people are on board, orange while
 * booked, white while free. It shows how full the bus is, not who sits where.
 */
export function BusFill({ capacity, booked, onBoard = 0, kept = 0, paid, className = "" }: { capacity: number; booked: number; onBoard?: number; /** Seats the company keeps for its own office. */ kept?: number; /** When given, paid seats are blue and only unpaid ones orange. */ paid?: number; className?: string }) {
  const seats = Math.max(1, Math.min(80, Math.round(capacity) || 1));
  const columns = Math.ceil(seats / 4);
  const width = columns * 11 + 26;
  const y = [5, 14, 27, 36];
  return (
    <svg viewBox={`0 0 ${width} 50`} style={{ width: width * 2, maxWidth: "100%" }} className={`block h-auto ${className}`} role="img" aria-label={`${booked} of ${capacity} seats booked${onBoard ? `, ${onBoard} on board` : ""}`}>
      <rect x="1" y="1" width={width - 2} height="48" rx="9" fill="#f4f8fd" stroke="#0d2655" strokeWidth="2" />
      <path d={`M${width - 11} 5h2a5 5 0 0 1 5 5v30a5 5 0 0 1-5 5h-2z`} fill="#0d2655" />
      {Array.from({ length: seats }, (_, i) => {
        const x = width - 24 - Math.floor(i / 4) * 11;
        const on = i < onBoard;
        const taken = i < booked;
        const own = !taken && i < booked + kept;
        const colour = on ? "#168c4b" : taken ? (paid !== undefined && i < paid ? "#2a5bb8" : "#f56600") : own ? "#8da2c2" : null;
        return <rect key={i} x={x} y={y[i % 4] + 0.75} width="8.5" height="7.5" rx="2" fill={colour ?? "#fff"} stroke={colour ?? "#a9b8cf"} strokeWidth="1" />;
      })}
    </svg>
  );
}

/** What the seat colours mean, with their numbers. */
export function BusKey({ booked, onBoard, free, kept = 0, left = false }: { booked: number; onBoard: number; free: number; kept?: number; /** The bus has gone, so nobody is still to come. */ left?: boolean }) {
  const parts = [
    onBoard > 0 && { colour: "bg-[#168c4b]", text: `${onBoard} on board` },
    booked - onBoard > 0 && { colour: "bg-orange", text: onBoard ? `${booked - onBoard} ${left ? "did not get on" : "still to come"}` : `${booked} booked` },
    kept > 0 && { colour: "bg-[#8da2c2]", text: `${kept} kept for your office` },
    { colour: "border-[1.5px] border-[#a9b8cf] bg-white", text: free ? `${free} free` : "Bus full" },
  ].filter((part): part is { colour: string; text: string } => Boolean(part));
  return (
    <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-[#43566a]">
      {parts.map((part) => <li key={part.text} className="flex items-center gap-1.5"><span aria-hidden="true" className={`h-3 w-3 rounded-[3px] ${part.colour}`} />{part.text}</li>)}
    </ul>
  );
}

/** A question over the page, sometimes with a reason to type. */
export function Ask({
  title,
  children,
  yes,
  no = "Go back",
  danger = false,
  reason,
  ready = true,
  onYes,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  yes: string;
  no?: string;
  danger?: boolean;
  /** Asks for a reason of at least 5 letters. */
  reason?: { label: string; placeholder?: string };
  /** False while the question still needs an answer inside it. */
  ready?: boolean;
  onYes: (reason: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={box}
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      className="m-0 mt-auto w-full max-w-none rounded-t-[24px] bg-white p-5 pb-8 text-navy-midnight shadow-2xl backdrop:bg-navy-midnight/60 sm:m-auto sm:max-w-md sm:rounded-[24px] sm:p-7"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          await onYes(text.trim());
          setBusy(false);
        }}
      >
        <h2 className="text-xl font-extrabold leading-tight tracking-[-0.01em] text-navy">{title}</h2>
        <div className="mt-2 grid gap-2 text-base leading-relaxed text-[#43566a]">{children}</div>
        {reason && (
          <label className="mt-4 block">
            <span className={fieldLabel}>{reason.label}</span>
            <textarea rows={3} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} placeholder={reason.placeholder} className={fieldInput} />
          </label>
        )}
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button type="submit" disabled={busy || !ready || Boolean(reason && text.trim().length < 5)} className={`${danger ? `${small} bg-red-700 text-white hover:bg-red-800` : smallNavy} min-h-[52px] sm:order-2`}>{busy ? "One moment" : yes}</button>
          <button type="button" disabled={busy} onClick={onClose} className={`${smallPlain} min-h-[52px]`}>{no}</button>
        </div>
      </form>
    </dialog>
  );
}

// --- Words for days and places -------------------------------------------

/** Today in Malawi (UTC+2 all year), as YYYY-MM-DD. */
export function today(): string {
  return new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10);
}

const spell = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...options }).replace(",", "");
export const longDay = (iso: string) => spell(iso, { weekday: "long", day: "numeric", month: "long" });
export const shortDay = (iso: string) => spell(iso, { weekday: "short", day: "numeric", month: "short" });

export function daysFromNow(iso: string): number {
  return Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000);
}

export function dayName(iso: string, long = false): string {
  const away = daysFromNow(iso);
  if (away === 0) return "Today";
  if (away === 1) return "Tomorrow";
  if (away === -1) return "Yesterday";
  return long ? longDay(iso) : shortDay(iso);
}

/** "Mzuzu City → Lilongwe" as its two ends. */
export function ends(label: string): { from: string; to: string } {
  const [from, to] = label.split(/ → | - /);
  return to ? { from, to } : { from: "", to: label };
}
export const toWords = (label: string) => label.replace(" → ", " to ").replace(" - ", " to ");
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
