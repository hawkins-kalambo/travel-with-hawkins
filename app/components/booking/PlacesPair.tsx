"use client";

import PlaceField from "../home/PlaceField";
import { IconArrowLeftRight } from "../Icon";

/** From and To in one box, with the button that turns the trip around. */
export default function PlacesPair({ from, to, onFrom, onTo, universities, wide = false }: { from: string; to: string; onFrom: (place: string) => void; onTo: (place: string) => void; universities: readonly string[]; /** Side by side on a computer. */ wide?: boolean }) {
  return (
    <div className={`relative rounded-2xl border-[1.5px] border-[#b9c5d8] bg-white focus-within:border-orange ${wide ? "lg:grid lg:grid-cols-2" : ""}`}>
      <PlaceField label="From" value={from} onChange={onFrom} universities={universities} exclude={to} className="pr-14" />
      <PlaceField label="To" value={to} onChange={onTo} universities={universities} exclude={from} className={`border-t border-[#d3dce9] pr-14 ${wide ? "lg:border-l lg:border-t-0 lg:pl-6" : ""}`} />
      <button
        type="button"
        aria-label="Swap From and To"
        onClick={() => {
          onFrom(to);
          onTo(from);
        }}
        className={`absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border-[1.5px] border-[#b9c5d8] bg-white text-navy transition hover:border-navy focus-visible:outline-2 focus-visible:outline-orange ${wide ? "lg:left-1/2 lg:right-auto lg:-translate-x-1/2" : ""}`}
      >
        <IconArrowLeftRight className={`h-[18px] w-[18px] rotate-90 ${wide ? "lg:rotate-0" : ""}`} />
      </button>
    </div>
  );
}
