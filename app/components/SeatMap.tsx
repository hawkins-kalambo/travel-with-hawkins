"use client";

import { DRIVER, type SeatLayout } from "@/lib/seatLayout";

// Draws a bus from above, front at the top. Three uses:
//   pick: travellers tap free seats (taken seats are greyed out);
//   edit: operators tap any place to turn a seat into a gap or back;
//   view: just shows it.

function SteeringWheel() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M3.5 10.5h6.3M14.2 10.5h6.3M12 14.2V21" />
    </svg>
  );
}

export default function SeatMap({
  layout,
  mode = "view",
  taken = [],
  selected = [],
  locked = [],
  office = [],
  kept = [],
  onSeat,
  onCell,
}: {
  layout: SeatLayout;
  mode?: "pick" | "edit" | "view";
  taken?: string[];
  selected?: string[];
  /** Edit mode: seats sold on upcoming trips, marked so the operator leaves them. */
  locked?: string[];
  /** Pick mode, for the bus company: seats it sold itself, and seats it keeps. */
  office?: string[];
  kept?: string[];
  onSeat?: (label: string) => void;
  onCell?: (row: number, column: number) => void;
}) {
  const takenSet = new Set(taken);
  const chosen = new Set(selected);
  const lockedSet = new Set(locked);
  const officeSet = new Set(office);
  const keptSet = new Set(kept);
  const columns = layout.rows[0]?.length ?? 4;

  return (
    <div className="inline-block rounded-b-[1.4rem] rounded-t-[2.6rem] border-[3px] border-navy bg-[#f1f5fb] px-3 pb-4 pt-3 sm:px-4">
      {/* The windscreen, so it is clear which end is the front. */}
      <p className="mx-auto mb-3 max-w-[11rem] rounded-b-md rounded-t-[1.6rem] bg-navy py-1.5 text-center text-xs font-semibold leading-none text-white">Front</p>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 2.5rem))` }} role="group" aria-label="Seat map">
        {layout.rows.flatMap((row, r) =>
          row.map((cell, c) => {
            const key = `${r}-${c}`;
            if (cell === DRIVER) {
              return (
                <div key={key} className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-200 text-slate-500" title="Driver">
                  <SteeringWheel />
                  <span className="sr-only">Driver</span>
                </div>
              );
            }
            if (cell === null) {
              return mode === "edit" ? (
                <button
                  key={key}
                  type="button"
                  onClick={() => onCell?.(r, c)}
                  className="h-10 w-10 rounded-lg border border-dashed border-slate-300 text-lg leading-none text-slate-300 hover:border-navy hover:text-navy"
                  aria-label={`Add a seat in row ${r + 1}, place ${c + 1}`}
                >
                  +
                </button>
              ) : (
                <div key={key} className="h-10 w-10" aria-hidden="true" />
              );
            }

            if (mode === "edit") {
              const isLocked = lockedSet.has(cell);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onCell?.(r, c)}
                  className={`relative h-10 w-10 rounded-lg border-2 text-sm font-semibold transition ${
                    isLocked ? "border-orange bg-orange/10 text-orange-text" : "border-navy/70 bg-white text-navy hover:bg-red-50 hover:border-red-400"
                  }`}
                  aria-label={`Seat ${cell}${isLocked ? ", booked on an upcoming trip" : ""}. Tap to remove.`}
                  title={isLocked ? "Booked on an upcoming trip" : "Tap to remove"}
                >
                  {cell}
                </button>
              );
            }

            if (officeSet.has(cell)) {
              return <div key={key} className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy text-sm font-bold text-white" role="img" aria-label={`Seat ${cell}, sold by you`}>{cell}</div>;
            }
            const isKept = keptSet.has(cell);
            const isTaken = takenSet.has(cell);
            const isChosen = chosen.has(cell);
            if (mode === "view" || isTaken) {
              return (
                <div
                  key={key}
                  className={`flex h-10 w-10 items-center justify-center rounded-lg border text-sm font-semibold ${
                    isTaken ? "border-transparent bg-[#c9d3e2] text-[#5b6b82] line-through" : "border-slate-300 bg-white text-slate-700"
                  }`}
                  aria-label={`Seat ${cell}${isTaken ? ", taken" : ""}`}
                >
                  {cell}
                </div>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSeat?.(cell)}
                aria-pressed={isChosen}
                aria-label={`Seat ${cell}${isChosen ? ", chosen" : isKept ? ", kept for your office" : ", free"}`}
                className={`h-10 w-10 rounded-b-md rounded-t-xl border-2 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${
                  isChosen ? "border-orange bg-orange text-navy-midnight shadow-[0_3px_0_#b34a00]" : isKept ? "border-dashed border-navy bg-[#dbe6f6] text-navy hover:border-orange" : "border-[#8da2c2] bg-white text-navy shadow-[0_3px_0_#c9d3e2] hover:border-orange"
                }`}
              >
                {cell}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

export function SeatLegend() {
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-slate-600 sm:justify-start">
      <li className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border-2 border-[#8da2c2] bg-white" /> Free</li>
      <li className="flex items-center gap-1.5"><span className="h-4 w-4 rounded bg-orange" /> Your seat</li>
      <li className="flex items-center gap-1.5"><span className="h-4 w-4 rounded bg-[#c9d3e2]" /> Taken</li>
    </ul>
  );
}
