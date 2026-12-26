"use client";

import { useId, useState } from "react";
import Link from "next/link";
import OperatorStars from "../components/OperatorStars";
import { IconChevronDown } from "../components/Icon";
import { OperatorBadge, shortPlace, TripLine } from "../components/booking/TripTicket";
import styles from "../components/booking/booking.module.css";
import { MiniCoach } from "../components/home/Coach";
import { formatMwk } from "@/lib/currency";
import { featureLabel } from "@/lib/vehicleFeatures";
import { formatDuration } from "@/lib/routeStops";
import { addDays, buildBookHref, formatTripDate, seatsLeftLabel, type BusOption, type JourneyPoint } from "@/lib/tripSearch";

type Search = { from: string; to: string; date: string; seats: number };

/**
 * One bus in the results. When the bus sells stops along the way it shows
 * where the traveller's part sits on the route, and lets them get on or off
 * somewhere else without searching again.
 */
export default function BusCard({ bus, pickup, tag, search }: { bus: BusOption; pickup: string | null; tag?: "Earliest" | "Cheapest"; search: Search }) {
  const points = bus.journey?.points ?? [];
  const start = points.findIndex((point) => point.place === search.from);
  const end = points.findIndex((point) => point.place === search.to);
  const [part, setPart] = useState({ on: start, off: end });
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const onWay = part.on >= 0 && part.off > part.on;
  const from = onWay ? points[part.on] : null;
  const to = onWay ? points[part.off] : null;
  const changed = onWay && (part.on !== start || part.off !== end);
  const fare = from && to ? to.fare - from.fare : bus.fare;
  const boardTime = changed && from?.time ? from.time : bus.departureTime;
  const arriveTime = changed ? to?.time ?? null : bus.arrivalTime;
  const boardDay = changed && from ? from.day : bus.journey?.day ?? 0;
  const minutes = changed && from && to ? minutesBetween(from, to) : bus.journey?.minutes ?? null;
  const arriveDay = to?.time ? to.day - boardDay : 0;
  const fromPlace = from?.place ?? search.from;
  const toPlace = to?.place ?? search.to;

  const tooFew = bus.available && bus.seatsLeft < search.seats;
  const vehicleLine = [bus.vehicle?.name, `${bus.capacity} seats`, ...(bus.vehicle?.features ?? []).slice(0, 2).map(featureLabel)].filter(Boolean).join(", ");
  const seatTone = !bus.available ? "text-slate-text" : bus.seatsLeft <= 5 ? "font-semibold text-amber-700" : "text-green-700";
  const hasStops = points.length > 2;

  const showRoute = hasStops && onWay;

  return (
    <article className={`${styles.ticket} min-w-0 ${bus.available ? "" : "opacity-75"}`}>
      <div className={`${styles.top} px-4 pb-4 pt-4 sm:px-6 sm:pt-5`}>
        <div className="flex items-center gap-3">
          <OperatorBadge operator={bus.operator} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold leading-snug">
              {bus.operator.name}
              <OperatorStars rating={bus.operator.rating} />
            </p>
            <p className="text-[13px] leading-snug text-slate-text">{vehicleLine}</p>
          </div>
          {tag && !changed && <span className="flex-none rounded-full bg-[#e4ecf7] px-2.5 py-1 text-[13px] font-bold leading-none text-navy">{tag}</span>}
        </div>

        <div className="mt-4">
          <TripLine from={fromPlace} to={toPlace} departs={boardTime} arrives={arriveTime} note={minutes ? `${formatDuration(minutes)}${arriveDay > 0 ? ", next day" : ""}` : null} />
        </div>

        {boardDay > 0 && (
          <p className="mt-3 rounded-xl bg-orange-soft px-3 py-2.5 text-[13px] font-semibold leading-snug text-orange-text">
            The bus reaches {shortPlace(fromPlace)} the next day, {formatTripDate(addDays(search.date, boardDay))} at {boardTime}.
          </p>
        )}
        {showRoute && open && <RouteLine points={points} on={part.on} off={part.off} />}
        {pickup && <p className="mt-2 text-[13px] text-slate-text">Pickup: {pickup}</p>}

        {showRoute && (
          <div className="mt-1.5">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen(!open)}
              className="-mb-2 flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-orange"
            >
              {open ? "Close stops" : `See all ${points.length} stops, or change yours`}
              <IconChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
            </button>
            {open && (
              <div id={panelId} className="mt-3 grid gap-3">
                <StopChoice
                  title="Where do you get on?"
                  points={points.slice(0, -1)}
                  chosen={part.on}
                  onChoose={(index) => setPart({ on: index, off: part.off > index ? part.off : points.length - 1 })}
                />
                <StopChoice
                  title="Where do you get off?"
                  points={points}
                  first={part.on + 1}
                  chosen={part.off}
                  onChoose={(index) => setPart({ on: part.on, off: index })}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`${styles.stub} flex items-center justify-between gap-3 px-4 pb-4 pt-3.5 sm:px-6 sm:pb-5`}>
        <div className="min-w-0">
          <p className="whitespace-nowrap text-xl font-extrabold leading-tight tracking-[-0.02em]" aria-live="polite">{fare > 0 ? formatMwk(fare) : "Fare by SMS"}</p>
          <p className="text-[13px] leading-snug text-slate-text">
            {fare > 0 && "per seat. "}
            <span className={seatTone}>{tooFew ? `Only ${bus.seatsLeft} left` : seatsLeftLabel(bus)}</span>
          </p>
        </div>
        {bus.available && !tooFew ? (
          <Link
            href={buildBookHref({ from: fromPlace, to: toPlace, date: search.date, seats: search.seats, routeId: bus.routeId, departureId: bus.departureId })}
            className="grid min-h-12 flex-none place-items-center rounded-xl bg-orange px-5 text-[15px] font-extrabold text-navy-midnight transition hover:bg-orange-bright focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-navy/40"
          >
            Choose seats
          </Link>
        ) : (
          <span className="grid min-h-12 flex-none place-items-center rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-text">{bus.available ? "Not enough seats" : "Full"}</span>
        )}
      </div>
    </article>
  );
}

function minutesBetween(from: JourneyPoint, to: JourneyPoint): number | null {
  if (!from.time || !to.time) return null;
  const at = (point: JourneyPoint) => point.day * 1440 + Number(point.time!.slice(0, 2)) * 60 + Number(point.time!.slice(3));
  return at(to) - at(from);
}

/** The whole route as a line, with the traveller's part in orange. */
function RouteLine({ points, on, off }: { points: JourneyPoint[]; on: number; off: number }) {
  const last = points.length - 1;
  const at = (index: number) => (index / last) * 100;
  // Names under the line: the traveller's two stops, and the ends when there is room.
  const named = [0, on, off, last].filter((index, position, all) => all.indexOf(index) === position);
  const shown = named.filter((index) => index === on || index === off || named.every((other) => other === index || Math.abs(at(other) - at(index)) > 24));
  return (
    <div className="mt-4 px-1.5" aria-hidden="true">
      <div className="relative h-3">
        <span className="absolute top-1/2 h-1 w-full -translate-y-1/2 rounded-full bg-[#d3dce9]" />
        <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-orange transition-all duration-300" style={{ left: `${at(on)}%`, width: `${at(off) - at(on)}%` }} />
        <span className="absolute -top-3 -translate-x-1/2 transition-all duration-300" style={{ left: `${at(on)}%` }}>
          <MiniCoach width={32} height={11} />
        </span>
        {points.map((point, index) => (
          <span
            key={point.place}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-white ${index === on || index === off ? "h-3 w-3" : "h-2 w-2"} ${index >= on && index <= off ? "border-orange" : "border-[#9fb2ce]"}`}
            style={{ left: `${at(index)}%` }}
          />
        ))}
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] leading-4">
        {shown.map((index) => (
          <span
            key={points[index].place}
            className={`absolute whitespace-nowrap ${index === on || index === off ? "font-bold text-navy-midnight" : "text-slate-text"} ${at(index) < 12 ? "-ml-1.5" : at(index) > 88 ? "-mr-1.5" : "-translate-x-1/2"}`}
            style={at(index) > 88 ? { right: `${100 - at(index)}%` } : { left: `${at(index)}%` }}
          >
            {shortPlace(points[index].place)}
          </span>
        ))}
      </div>
    </div>
  );
}

function StopChoice({ title, points, chosen, first = 0, onChoose }: { title: string; points: JourneyPoint[]; chosen: number; first?: number; onChoose: (index: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-bold text-navy-midnight">{title}</legend>
      <div className="flex flex-wrap gap-1.5">
        {points.map((point, index) =>
          index < first ? null : (
            <button
              key={point.place}
              type="button"
              aria-pressed={index === chosen}
              onClick={() => onChoose(index)}
              className={`min-h-11 rounded-xl border-[1.5px] px-3 text-[13px] transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${index === chosen ? "border-navy bg-navy text-white" : "border-[#b9c5d8] bg-white text-navy hover:border-navy"}`}
            >
              <strong>{shortPlace(point.place)}</strong> {point.time ?? ""}
            </button>
          )
        )}
      </div>
    </fieldset>
  );
}
