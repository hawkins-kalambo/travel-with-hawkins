"use client";

import { type FormEvent, type Ref } from "react";
import { IconSearch } from "../Icon";
import PlaceSelect from "../PlaceSelect";

type TripSearchCardProps = {
  formRef: Ref<HTMLFormElement>;
  fromSelectRef: Ref<HTMLSelectElement>;
  from: string;
  onFromChange: (value: string) => void;
  to: string;
  onToChange: (value: string) => void;
  onSwap: () => void;
  universities: string[];
  travelDate: string;
  onDateChange: (value: string) => void;
  seats: number;
  onSeatsChange: (value: number) => void;
  today: string;
  // Why the current From/To can't be searched yet (lib/places.ts), if so.
  problem: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

// Nationwide search: From -> To -> Date -> Passengers, like any bus site.
// Universities are just another kind of place in the lists.
export default function TripSearchCard({
  formRef,
  fromSelectRef,
  from,
  onFromChange,
  to,
  onToChange,
  onSwap,
  universities,
  travelDate,
  onDateChange,
  seats,
  onSeatsChange,
  today,
  problem,
  onSubmit,
}: TripSearchCardProps) {
  const ready = Boolean(from && to && !problem);

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-8">
      <form
        id="trip-search"
        ref={formRef}
        onSubmit={onSubmit}
        className="w-full -translate-y-10 rounded-2xl border border-border-light bg-white p-4 text-text-dark shadow-[0_22px_60px_rgba(11,25,49,0.18)] sm:-translate-y-14 sm:p-5"
      >
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_0.82fr_0.6fr_auto] lg:items-end">
          <label className="block text-sm font-bold text-navy">
            <span className="mb-1.5 block text-xs">From</span>
            <PlaceSelect selectRef={fromSelectRef} required value={from} onChange={onFromChange} universities={universities} placeholder="Leaving from" />
          </label>

          <button
            type="button"
            onClick={onSwap}
            aria-label="Swap From and To"
            className="hidden min-h-12 items-center justify-center rounded-xl border border-border-light px-3 text-lg font-black text-navy transition hover:border-orange hover:text-orange lg:inline-flex"
          >
            ⇄
          </button>

          <label className="block text-sm font-bold text-navy">
            <span className="mb-1.5 flex items-center justify-between text-xs">
              To
              <button type="button" onClick={onSwap} className="font-black text-orange lg:hidden">
                ⇅ Swap
              </button>
            </span>
            <PlaceSelect required value={to} onChange={onToChange} universities={universities} placeholder="Going to" exclude={from} />
          </label>

          <label className="block text-sm font-bold text-navy">
            <span className="mb-1.5 block text-xs">Travel date</span>
            <input className="template-input" type="date" value={travelDate} min={today} onChange={(e) => onDateChange(e.target.value)} />
          </label>

          <label className="block text-sm font-bold text-navy">
            <span className="mb-1.5 block text-xs">Passengers</span>
            <select className="template-input" value={seats} onChange={(e) => onSeatsChange(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={!ready}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-orange px-5 text-sm font-black text-white transition hover:bg-orange-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/30 disabled:cursor-not-allowed disabled:bg-slate-300 md:col-span-2 lg:col-span-1"
          >
            <IconSearch className="h-4 w-4" />
            Search Trips
          </button>
        </div>
        {from && to && problem ? (
          <p className="mt-3 text-xs font-semibold text-red-600" aria-live="polite">
            {problem}
          </p>
        ) : !ready ? (
          <p className="mt-3 text-xs text-slate-500" aria-live="polite">
            Choose where you&apos;re leaving from and where you&apos;re going.
          </p>
        ) : null}
      </form>
    </div>
  );
}
