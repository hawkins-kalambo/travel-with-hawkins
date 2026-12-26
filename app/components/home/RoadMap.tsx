"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatMwk } from "@/lib/currency";
import {
  ALL_ROADS,
  LAKE_OUTLINE,
  LAND_AND_LAKE_OUTLINE,
  MALAWI_OUTLINE,
  MAP_HEIGHT,
  MAP_TOWNS,
  MAP_WIDTH,
  mapTown,
  NAMED_ON_RIGHT,
  roadPath,
  roadPoints,
  townPosition,
  type MapTown,
} from "@/lib/malawiMap";
import { placeLabel } from "@/lib/placeSearch";
import { universityCode } from "@/lib/journeyScene";
import { roadInfo } from "@/lib/roadInfo";
import type { RouteRowLike } from "@/lib/routeCards";
import { buildBookHref, buildTripsHref, formatTripDate, parseBusesResponse, type BusOption } from "@/lib/tripSearch";
import { malawiToday } from "@/lib/tripLookup";
import { addDays } from "@/lib/tripSearch";
import { IconArrowLeftRight } from "../Icon";
import { MiniCoach } from "./Coach";
import { prefersLessMotion, useInView } from "./useInView";
import styles from "./home.module.css";

type UpcomingTrip = BusOption & { from: string; to: string; travelDate: string };

const lightButton = "inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-white px-4 text-sm lg:min-h-12 lg:px-5 lg:text-base font-bold text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange";

/** "Mzuzu", or "MZUNI" for a campus: short enough for a ticket. */
function shortPlace(place: string): string {
  return universityCode(place) ?? placeLabel(place);
}

/** "On the way: Ekwendeni, Chiweta and Uliwa", a few places spread along the road. */
function onTheWay(from: MapTown, to: MapTown): string {
  const between = roadPoints(from, to).slice(1, -1);
  if (between.length === 0) return "";
  const shown = between.length <= 4 ? between : [0.1, 0.37, 0.63, 0.9].map((share) => between[Math.round(share * (between.length - 1))]);
  const more = between.length - shown.length;
  return `On the way: ${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

function dayLabel(date: string): string {
  const today = malawiToday();
  if (date === today) return "today";
  if (date === addDays(today, 1)) return "tomorrow";
  return formatTripDate(date);
}

/**
 * "Pick your road": a map of Malawi where the bus drives the road between two
 * towns, next to the next trips operators have posted. Prices are only ever
 * the ones operators set.
 */
export default function RoadMap({ routes, travelDate, seats }: { routes: RouteRowLike[] | null; travelDate: string; seats: number }) {
  const [road, setRoad] = useState<{ from: MapTown; to: MapTown }>({ from: "Mzuzu", to: "Karonga" });
  const [trips, setTrips] = useState<UpcomingTrip[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/trips/upcoming")
      .then((response) => response.json())
      .then((data: { trips?: Record<string, unknown>[] }) => {
        if (cancelled) return;
        const rows = data.trips ?? [];
        const buses = parseBusesResponse({ success: true, buses: rows });
        setTrips(
          buses.flatMap((bus) => {
            const row = rows.find((item) => item.departureId === bus.departureId);
            return row ? [{ ...bus, from: String(row.from), to: String(row.to), travelDate: String(row.travelDate) }] : [];
          })
        );
      })
      .catch(() => !cancelled && setTrips([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const info = useMemo(() => roadInfo(routes ?? [], road.from, road.to), [routes, road]);
  const flip = () => setRoad({ from: road.to, to: road.from });
  const pick = (town: MapTown) => (town === road.from ? flip() : setRoad({ from: road.from, to: town }));
  const showTrip = (trip: UpcomingTrip) => {
    const from = mapTown(trip.from);
    const to = mapTown(trip.to);
    if (from && to && from !== to && (from !== road.from || to !== road.to)) setRoad({ from, to });
  };

  return (
    <section id="buses" aria-labelledby="road-heading" className="mt-8 scroll-mt-16 overflow-hidden bg-navy text-white lg:mt-[84px]">
      <div className="mx-auto max-w-[1168px] px-5 pb-7 pt-8 sm:px-6 lg:pb-[52px] lg:pt-[76px]">
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-5 md:grid-cols-2 md:gap-7 lg:grid-cols-[minmax(0,1fr)_380px_minmax(0,1fr)]">
          <div className="contents lg:block">
            <div className="md:col-span-2">
              <h2 id="road-heading" className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] lg:text-[46px]">Pick your road</h2>
              <p className="mt-1 text-sm leading-normal text-[#dce5f3] lg:mb-7 lg:mt-2 lg:text-[17px]">Tap a town and the bus shows you the way.</p>
            </div>
            <div aria-live="polite" className="order-2 self-center rounded-2xl bg-[#15356e] p-4 lg:rounded-[20px] lg:p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-lg font-extrabold leading-tight tracking-[-0.02em] lg:text-2xl">
                  {road.from} to {road.to}
                </p>
                <button type="button" onClick={flip} aria-label="Go the other way" className="grid h-11 w-11 flex-none place-items-center rounded-full border-[1.5px] border-[#7e9ccb] transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange">
                  <IconArrowLeftRight className="h-5 w-5" />
                </button>
              </div>
              {routes === null ? (
                <div className="mt-3 h-[62px] animate-pulse rounded-xl bg-white/10" aria-label="Loading" />
              ) : (
                <>
                  <p className="mt-1 text-sm leading-normal text-[#dce5f3] lg:mt-2.5 lg:text-base">{info.text}</p>
                  <p className="mt-1 text-base font-extrabold lg:text-xl">{info.fare ? `${formatMwk(info.fare)} per seat` : info.kind === "none" ? "Leave your number and we'll text you" : "Fare on request"}</p>
                </>
              )}
              <p className="mt-1.5 text-[13px] leading-snug text-[#b9cbe6] lg:text-sm">{onTheWay(road.from, road.to)}</p>
              <Link
                href={buildTripsHref({ from: info.from, to: info.to, date: travelDate || undefined, seats })}
                className="mt-3 flex min-h-[46px] items-center justify-center rounded-xl bg-orange text-[15px] lg:mt-4 lg:min-h-[50px] lg:text-base font-extrabold text-navy-midnight transition hover:bg-orange-bright focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
              >
                {info.kind === "none" ? "Ask for this trip" : "Find buses"}
              </Link>
            </div>
          </div>

          <MapPicture from={road.from} to={road.to} onPick={pick} />

          <div className="order-3 md:col-span-2 lg:col-span-1">
            {trips === null || trips.length > 0 ? (
              <>
                <h3 className="mb-3 text-[17px] font-extrabold lg:mb-3.5 lg:text-xl">Trips from our operators</h3>
                <div className={`${styles.swipe} -mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 md:mx-0 md:grid md:grid-cols-2 md:gap-4 md:overflow-visible md:p-0 lg:grid-cols-1`}>
                  {trips === null
                    ? [0, 1].map((index) => <div key={index} className="h-[186px] w-[276px] flex-none animate-pulse rounded-[18px] bg-white/10 md:w-auto" />)
                    : trips.slice(0, 2).map((trip) => <Ticket key={trip.departureId} trip={trip} seats={seats} onShow={() => showTrip(trip)} />)}
                </div>
              </>
            ) : (
              <p className="rounded-2xl bg-[#15356e] p-4 text-sm leading-normal lg:p-5 lg:text-base text-[#dce5f3]">New trips appear here as soon as bus companies post them.</p>
            )}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-4 border-t border-[#2b4577] pt-5 lg:mt-14 lg:gap-8 lg:pt-7">
          <p className="text-[13px] leading-snug text-[#dce5f3] lg:text-base lg:leading-normal">
            <strong className="block text-[15px] text-white lg:text-xl">Run buses, cars or tours?</strong>
            Post your routes and prices, and get booked online.
          </p>
          <Link href="/operator/register" className={`${lightButton} flex-none`}>
            Become a partner
          </Link>
        </div>
      </div>
    </section>
  );
}

function MapPicture({ from, to, onPick }: { from: MapTown; to: MapTown; onPick: (town: MapTown) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGPathElement>(null);
  const busRef = useRef<SVGGElement>(null);
  const inView = useInView(boxRef);
  const road = roadPath(from, to);

  // Drive the bus along the road, drawing the line behind it.
  useEffect(() => {
    const line = lineRef.current;
    const bus = busRef.current;
    if (!line || !bus || !inView) return;
    const length = line.getTotalLength();
    const place = (share: number) => {
      const point = line.getPointAtLength(length * share);
      bus.setAttribute("transform", `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
      line.style.strokeDasharray = String(length);
      line.style.strokeDashoffset = String(length * (1 - share));
    };
    if (prefersLessMotion()) {
      place(1);
      return;
    }
    const duration = 900 + length * 5;
    let start = 0;
    let frame = 0;
    const step = (time: number) => {
      if (!start) start = time;
      const t = Math.min(1, (time - start) / duration);
      place(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      if (time - start > duration + 2200) start = time;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [road, inView]);

  const tilt = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = boxRef.current;
    if (!box || event.pointerType !== "mouse" || prefersLessMotion()) return;
    const area = box.getBoundingClientRect();
    const x = (event.clientX - area.left - area.width / 2) / area.width;
    const y = (event.clientY - area.top - area.height / 2) / area.height;
    box.style.transform = `perspective(1100px) rotateX(${12 - y * 9}deg) rotateY(${x * 14}deg)`;
  };

  return (
    <div className="order-1 lg:py-0" onPointerMove={tilt} onPointerLeave={() => boxRef.current?.style.removeProperty("transform")}>
      <div ref={boxRef} className={`${styles.map} ${inView ? "" : styles.paused} relative mx-auto aspect-[300/715] w-[176px] lg:w-[276px]`}>
        <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <path id="land-and-lake" d={LAND_AND_LAKE_OUTLINE} />
            <clipPath id="lake-shape">
              <path d={LAKE_OUTLINE} />
            </clipPath>
          </defs>
          {[12, 9, 6, 3].map((depth) => (
            <use key={depth} href="#land-and-lake" y={depth} fill="#050D1C" />
          ))}
          <path d={MALAWI_OUTLINE} fill="#1D4A86" stroke="#6F9BD6" strokeWidth="1.5" strokeLinejoin="round" />
          <path d={LAKE_OUTLINE} fill="#5CC3E8" stroke="#A9E2F6" strokeWidth="1.2" strokeLinejoin="round" />
          <g clipPath="url(#lake-shape)">
            <path className={styles.waves} stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" opacity=".75" d="M140 52h12M150 84h14M170 118h13M160 150h12M182 330h13M168 356h12M196 372h14M180 398h13M206 418h12M192 436h11" />
          </g>
          <text x="163" y="236" transform="rotate(84 163 236)" textAnchor="middle" fontSize="15" fontWeight="700" fill="#0B2A4A">
            Lake Malawi
          </text>
          <path d={ALL_ROADS} fill="none" stroke="#FFFFFF" strokeOpacity=".42" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
          <path ref={lineRef} d={road} fill="none" stroke="#FF7A1A" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
          <g ref={busRef} transform="translate(124 196)">
            <circle className={styles.ping} r="13" fill="#FF7A1A" />
            <circle r="11" fill="#F56600" stroke="#FFFFFF" strokeWidth="2.5" />
            <path d="M-5-4.500H5V3H-5zM-5-.500H5M-3 3v2M3 3v2" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
          </g>
        </svg>
        {MAP_TOWNS.map((town) => {
          const { x, y } = townPosition(town);
          const chosen = town === from || town === to;
          const onRight = NAMED_ON_RIGHT.includes(town);
          return (
            <button
              key={town}
              type="button"
              onClick={() => onPick(town)}
              aria-pressed={chosen}
              aria-label={town === from ? `Leaving from ${town}. Go the other way` : `Show the road from ${from} to ${town}`}
              className={`absolute -mt-5 flex h-10 items-center gap-1 whitespace-nowrap rounded-lg text-xs font-bold lg:-mt-[22px] lg:h-11 lg:gap-1.5 lg:text-[15px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange ${onRight ? "-ml-1.5 lg:-ml-[7px]" : "-mr-1.5 flex-row-reverse lg:-mr-[7px]"}`}
              style={onRight ? { left: `${x}%`, top: `${y}%` } : { right: `${100 - x}%`, top: `${y}%` }}
            >
              <span className={`h-3 w-3 flex-none rounded-full border-[2.5px] border-white lg:h-3.5 lg:w-3.5 lg:border-[3px] transition-colors ${chosen ? "bg-orange" : "bg-navy"}`} />
              <span className={`rounded-md px-1.5 py-0.5 leading-tight lg:rounded-lg lg:px-2 lg:py-1 transition-colors ${chosen ? "bg-white text-navy" : "bg-navy-midnight/70 text-white"}`}>{town}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Ticket({ trip, seats, onShow }: { trip: UpcomingTrip; seats: number; onShow: () => void }) {
  const initials = trip.operator.name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
  return (
    <article className={`${styles.ticket} w-[276px] flex-none snap-start scroll-ml-5 md:w-auto`} onMouseEnter={onShow}>
      <div className={`${styles.ticketTop} px-4 pb-3 pt-3.5 lg:px-[22px] lg:pb-[18px] lg:pt-5`}>
        <div className="flex items-center gap-2.5 lg:gap-3">
          {trip.operator.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
            <img src={trip.operator.logoUrl} alt="" width={44} height={44} className="h-9 w-9 flex-none rounded-lg lg:h-11 lg:w-11 lg:rounded-xl border border-border-light bg-white object-contain p-1" />
          ) : (
            <span aria-hidden="true" className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-[#e4ecf7] text-xs lg:h-11 lg:w-11 lg:rounded-xl lg:text-[15px] font-extrabold text-navy">{initials}</span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-snug lg:text-base">{trip.operator.name}</p>
            <p className="truncate text-xs leading-snug text-slate-text lg:text-sm">{[trip.vehicle?.name, `${trip.capacity} seats`].filter(Boolean).join(", ")}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2.5 text-xl lg:mt-[18px] lg:gap-3 lg:text-[27px] font-extrabold leading-none tracking-[-0.02em] text-navy">
          <span>{trip.departureTime}</span>
          <span aria-hidden="true" className={styles.line}>
            <span className={styles.lineBus}>
              <MiniCoach width={46} height={16} />
            </span>
          </span>
          {trip.arrivalTime && <span>{trip.arrivalTime}</span>}
        </div>
        <div className="mt-1 flex justify-between gap-3 text-[13px] font-semibold lg:mt-1.5 lg:text-[15px]">
          <span>{shortPlace(trip.from)}</span>
          <span>{shortPlace(trip.to)}</span>
        </div>
      </div>
      <div className={`${styles.ticketStub} flex items-center justify-between gap-2.5 px-4 pb-3 pt-2.5 lg:px-[22px] lg:pb-5 lg:pt-4`}>
        <div>
          <p className="text-base font-extrabold leading-tight lg:text-xl">{trip.fare > 0 ? formatMwk(trip.fare) : "Fare on request"}</p>
          <p className="whitespace-nowrap text-xs text-slate-text lg:text-sm">per seat, {dayLabel(trip.travelDate)}</p>
        </div>
        <Link
          href={buildBookHref({ from: trip.from, to: trip.to, date: trip.travelDate, seats, routeId: trip.routeId, departureId: trip.departureId })}
          className="inline-flex min-h-11 items-center whitespace-nowrap rounded-xl bg-navy px-3 text-[13px] lg:min-h-[46px] lg:px-[18px] lg:text-[15px] font-bold text-white transition hover:bg-navy-secondary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange"
        >
          Choose seats
        </Link>
      </div>
    </article>
  );
}
