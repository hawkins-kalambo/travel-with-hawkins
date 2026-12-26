"use client";

import { useEffect, useState } from "react";
import SeatMap, { SeatLegend } from "@/app/components/SeatMap";
import { nextSeatChoice, type SeatLayout } from "@/lib/seatLayout";

/**
 * The seat map of the chosen bus. Shows nothing when the bus has no map (the
 * traveller then just books a number of seats). Change reloadKey to fetch the
 * map again, e.g. after a seat was taken by someone else.
 */
export default function SeatPicker({
  departureId,
  seats,
  selected,
  onChange,
  onMap,
  reloadKey = 0,
}: {
  departureId: string;
  seats: number;
  selected: string[];
  onChange: (labels: string[]) => void;
  onMap: (hasMap: boolean) => void;
  reloadKey?: number;
}) {
  const [map, setMap] = useState<{ id: string; layout: SeatLayout; taken: string[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/departures/${departureId}/seats`, { cache: "no-store" });
        const result = await res.json();
        if (cancelled) return;
        if (result?.success && result.layout) {
          setMap({ id: departureId, layout: result.layout, taken: result.taken ?? [] });
          onMap(true);
        } else {
          setMap(null);
          onMap(false);
        }
      } catch {
        if (!cancelled) {
          setMap(null);
          onMap(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // onMap is a state setter from the parent; refetch only for a new trip or reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departureId, reloadKey]);

  // Fewer passengers than chosen seats: keep the latest choices.
  useEffect(() => {
    if (selected.length > seats) onChange(selected.slice(-seats));
  }, [selected, seats, onChange]);

  if (!map || map.id !== departureId) return null;
  const free = selected.filter((label) => !map.taken.includes(label));
  const remaining = seats - free.length;

  return (
    <div>
      <p className={`text-[15px] leading-snug ${remaining > 0 ? "text-slate-text" : "font-bold text-navy"}`} aria-live="polite">
        {remaining > 0
          ? `Tap ${free.length ? `${remaining} more` : remaining === 1 ? "the seat you want" : `the ${remaining} seats you want`}${free.length ? `. You have ${free.join(", ")}` : ""}.`
          : `You chose ${free.length === 1 ? "seat" : "seats"} ${free.join(", ")}.`}
      </p>
      <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-8">
        <div className="max-w-full overflow-x-auto">
          <SeatMap layout={map.layout} mode="pick" taken={map.taken} selected={free} onSeat={(label) => onChange(nextSeatChoice(free, label, seats))} />
        </div>
        <div className="space-y-3 text-sm leading-snug text-slate-text sm:max-w-[13rem] sm:pt-16">
          <SeatLegend />
          <p className="text-center sm:text-left">Your seat number is on your ticket and the conductor&apos;s list.</p>
        </div>
      </div>
    </div>
  );
}
