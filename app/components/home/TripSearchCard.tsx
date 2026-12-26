"use client";

import { type FormEvent, type Ref, useState } from "react";
import { addDays, formatTripDate } from "@/lib/tripSearch";
import { IconArrowLeftRight, IconSearch } from "../Icon";
import { MiniCoach } from "./Coach";
import PlaceField from "./PlaceField";
import styles from "./home.module.css";

type TripSearchCardProps = {
  formRef: Ref<HTMLFormElement>;
  fromRef: Ref<HTMLInputElement>;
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
  searching: boolean;
  onSubmit: () => void;
};

const box = "rounded-2xl border-[1.5px] border-[#b9c5d8] bg-white focus-within:border-navy";
const stepper = "grid h-11 w-11 place-items-center rounded-full text-2xl leading-none text-navy transition hover:bg-off-white disabled:text-slate-300";

// Nationwide search: From -> To -> Date -> Passengers. Universities are just
// another kind of place. The "Bus" tab of the home page's ServiceSearch box.
export default function TripSearchCard({
  formRef,
  fromRef,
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
  searching,
  onSubmit,
}: TripSearchCardProps) {
  const [tried, setTried] = useState(false);
  const tomorrow = today ? addDays(today, 1) : "";
  const otherDate = Boolean(travelDate && travelDate !== today && travelDate !== tomorrow);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (problem) {
      setTried(true);
      return;
    }
    onSubmit();
  };

  const day = (active: boolean) =>
    `relative flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-xl border-[1.5px] px-2 text-sm font-bold text-navy transition lg:flex-none lg:text-[15px] lg:px-[18px] ${
      active ? "border-navy bg-[#e4ecf7]" : "border-[#b9c5d8] bg-white hover:border-navy"
    }`;

  return (
    <form id="trip-search" ref={formRef} onSubmit={submit} noValidate className="scroll-mt-24 text-navy-midnight">
      <div className="grid gap-2.5 lg:grid-cols-[1fr_190px_210px] lg:gap-3">
        <div className={`${box} relative grid lg:grid-cols-[1fr_74px_1fr]`}>
          <PlaceField label="From" inputRef={fromRef} value={from} onChange={onFromChange} universities={universities} exclude={to} invalid={tried && !from} className="pr-16 lg:pr-0" />
          <div className="mx-4 h-px bg-border-light lg:hidden" />
          <button
            type="button"
            onClick={onSwap}
            aria-label="Swap From and To"
            className="absolute right-3.5 top-1/2 z-10 -mt-[22px] grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-[#b9c5d8] bg-white text-navy transition hover:border-navy lg:static lg:m-auto"
          >
            <IconArrowLeftRight className="h-[18px] w-[18px] rotate-90 lg:h-5 lg:w-5 lg:rotate-0" />
          </button>
          <PlaceField label="To" value={to} onChange={onToChange} universities={universities} exclude={from} invalid={tried && !to} className="pr-16 lg:pr-0" />
        </div>

        <fieldset className="min-w-0 lg:order-last lg:col-span-3 lg:flex lg:items-center lg:gap-4">
          <legend className="mb-1.5 text-xs font-semibold text-slate-text lg:float-left lg:mb-0 lg:text-[15px]">Travel date</legend>
          <div className="flex gap-2 lg:flex-1 lg:items-center lg:gap-2.5">
            <button type="button" className={day(Boolean(today) && travelDate === today)} aria-pressed={travelDate === today} onClick={() => onDateChange(today)}>
              Today
            </button>
            <button type="button" className={day(Boolean(tomorrow) && travelDate === tomorrow)} aria-pressed={travelDate === tomorrow} onClick={() => onDateChange(tomorrow)}>
              Tomorrow
            </button>
            <label className={day(otherDate)}>
              <span aria-hidden="true">{otherDate ? formatTripDate(travelDate) : "Pick a date"}</span>
              <input
                type="date"
                aria-label="Pick another travel date"
                min={today}
                value={travelDate}
                onChange={(event) => event.target.value && onDateChange(event.target.value)}
                onClick={(event) => {
                  try {
                    event.currentTarget.showPicker();
                  } catch {
                    // Older browsers open their own picker.
                  }
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <p className="ml-auto hidden text-[15px] text-slate-text lg:block">Pay with Airtel Money, TNM Mpamba or card. Ticket by SMS.</p>
          </div>
        </fieldset>

        <div className={`${box} flex items-center justify-between py-0.5 pl-4 pr-1 lg:py-2 lg:pr-1.5`} role="group" aria-label="Passengers">
          <div className="flex items-baseline gap-2 lg:block">
            <p className="text-sm font-semibold text-slate-text lg:text-[13px]">Passengers</p>
            <p className="text-base font-bold leading-tight lg:text-lg lg:font-semibold" aria-live="polite">{seats}</p>
          </div>
          <div className="flex">
            <button type="button" className={stepper} aria-label="One passenger less" disabled={seats <= 1} onClick={() => onSeatsChange(seats - 1)}>
              −
            </button>
            <button type="button" className={stepper} aria-label="One more passenger" disabled={seats >= 10} onClick={() => onSeatsChange(seats + 1)}>
              +
            </button>
          </div>
        </div>

        <button
          type="submit"
          aria-busy={searching}
          className="relative min-h-[50px] overflow-hidden rounded-xl bg-orange px-5 text-base lg:min-h-[58px] lg:rounded-2xl lg:text-lg font-extrabold text-navy-midnight transition hover:bg-orange-bright focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"
        >
          <span className={`inline-flex items-center gap-2.5 transition-opacity ${searching ? "opacity-0" : ""}`}>
            <IconSearch className="h-5 w-5" />
            Search buses
          </span>
          {searching && (
            <span className={styles.drive} aria-hidden="true">
              <MiniCoach />
            </span>
          )}
        </button>
      </div>

      <p className="mt-3 text-sm font-semibold text-red-700 empty:hidden" role="alert">
        {tried && problem ? problem : ""}
      </p>
      <p className="mt-2.5 text-center text-xs leading-normal text-slate-text lg:hidden">Pay by Airtel Money, Mpamba or card. Ticket by SMS.</p>
    </form>
  );
}
