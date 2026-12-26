import type { ReactNode } from "react";
import { AIRPORTS, type ServiceKind } from "@/lib/serviceRequests";
import { tourPlaceFor } from "@/lib/tourPlaces";
import styles from "./services.module.css";

// What the traveller has asked for so far, written onto something they will
// recognise and that is theirs: a luggage tag, a car's key tag, a postcard. It
// only repeats the traveller's own words, so it promises nothing that differs
// from one operator to the next.

export type TripDraft = {
  service: ServiceKind;
  pickup: string; destination: string; airport: string; town: string;
  travelDate: string; travelTime: string; asap: boolean;
  passengers: number; bags: number; days: number; withDriver: boolean;
  flightNumber: string; name: string;
};

const TOWN_OF: Record<string, string> = { LLW: "Lilongwe", BLZ: "Blantyre", ZZU: "Mzuzu" };
/** "Kamuzu International Airport (LLW), Lilongwe" in short: its town and code. */
export function airportShort(airport: string): { town: string; code: string } {
  const code = airport.match(/\(([A-Z]{3})\)/)?.[1] ?? "";
  return { town: TOWN_OF[code] ?? airport, code };
}
export const AIRPORT_CHOICES = AIRPORTS.map((value) => ({ value, name: value.replace(/ \(.*$/, ""), ...airportShort(value) }));

const shift = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export function dayText(date: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : "";
}
/** The last day of a car hire: hiring for 1 day ends the same day. */
export const lastDay = (date: string, days: number) => dayText(date) && dayText(shift(date, days - 1));

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

function Words({ value, empty, className = "" }: { value: string; empty: string; className?: string }) {
  return <span key={value ? "filled" : "empty"} className={`block [overflow-wrap:anywhere] ${className} ${value ? styles.write : "opacity-45"}`}>{value || empty}</span>;
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs leading-snug text-slate-text">{label}</dt>
      <dd className="text-[15px] font-bold leading-snug">{children}</dd>
    </div>
  );
}

export default function TripCard({ trip, reference }: { trip: TripDraft; reference?: string }) {
  const when = trip.asap ? "As soon as possible" : [dayText(trip.travelDate), trip.travelTime].filter(Boolean).join(", ");
  const stamp = reference && <p className={styles.sent}>Sent {reference}</p>;

  if (trip.service === "airport_pickup" || trip.service === "airport_dropoff") {
    const landing = trip.service === "airport_pickup";
    const airport = airportShort(trip.airport);
    const place = <Words value={(landing ? trip.destination : trip.pickup).trim()} empty="your hotel or address" className="!inline" />;
    return (
      <figure aria-label="Your luggage tag" className={styles.bagTag}>
        <svg className={styles.strap} viewBox="0 0 120 74" aria-hidden="true">
          <path d="M60 66C16 40 22 6 60 6S104 40 60 66" fill="none" stroke="#f56600" strokeWidth="9" strokeLinecap="round" />
        </svg>
        <div className={styles.bagPaper}>
          <span aria-hidden="true" className={styles.eyelet} />
          <div className="flex items-end justify-between gap-4 px-6 pt-12">
            <div>
              <p className="text-[15px] font-bold leading-none text-orange-text">{landing ? "Landing at" : "Flying from"}</p>
              <p className="mt-1.5 text-[64px] font-extrabold leading-[0.85] tracking-[-0.04em] text-navy">{airport.code}</p>
            </div>
            <span aria-hidden="true" className={styles.bars} />
          </div>
          <p className="px-6 pt-4 text-lg font-extrabold leading-snug">{landing ? <>{airport.town} airport to {place}</> : <>{place} to {airport.town} airport</>}</p>
          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 border-t-2 border-dashed border-[#c2cedf] px-6 pb-5 pt-4">
            <Line label="Name"><Words value={trip.name.trim()} empty="Your name" /></Line>
            <Line label="Flight"><Words value={trip.flightNumber.trim().toUpperCase()} empty="Not given" /></Line>
            <Line label={landing ? "You land" : "Flight leaves"}>{when || "Choose a time"}</Line>
            <Line label="Travelling">{people(trip.passengers)}, {trip.bags} {trip.bags === 1 ? "bag" : "bags"}</Line>
          </dl>
          {stamp && <div className="-mt-1 flex justify-end px-6 pb-5">{stamp}</div>}
        </div>
      </figure>
    );
  }

  if (trip.service === "car_hire") {
    const until = trip.days > 1 ? lastDay(trip.travelDate, trip.days) : "";
    return (
      <figure aria-label="Your key tag" className={styles.tag}>
          <svg className={styles.keys} viewBox="0 0 84 132" aria-hidden="true">
          <circle cx="58" cy="30" r="22" fill="none" stroke="#8b9ab3" strokeWidth="5" />
          <g transform="rotate(14 40 50)">
            <rect x="22" y="44" width="30" height="44" rx="10" fill="#0d2655" />
            <circle cx="37" cy="54" r="4" fill="#f4f8fd" />
            <path d="M29 66h16M29 74h16" stroke="#6f8bc0" strokeWidth="3" strokeLinecap="round" />
            <path d="M32 88h10v34l-5 6-5-5v-5l3-3-3-3v-5l3-3-3-3Z" fill="#c7d2e2" />
          </g>
        </svg>
        <div className="py-5 pl-12 pr-5">
          <p className="text-[30px] font-extrabold leading-none tracking-[-0.02em]">{trip.town.replace(/ City$/, "")}</p>
          <p className="mt-2 text-lg font-extrabold leading-tight">{trip.days} {trip.days === 1 ? "day" : "days"}, {trip.withDriver ? "with a driver" : "self-drive"}</p>
          <p className="mt-1 text-[15px] font-semibold leading-snug">{dayText(trip.travelDate) || "Choose the first day"}{until && ` to ${until}`}</p>
          {trip.name.trim() && <p className="mt-3 border-t-2 border-navy-midnight/20 pt-2.5 text-[15px] font-bold"><Words value={trip.name.trim()} empty="" /></p>}
          {stamp && <div className="mt-3 flex justify-end">{stamp}</div>}
        </div>
      </figure>
    );
  }

  if (trip.service === "tour") {
    const place = tourPlaceFor(trip.destination);
    return (
      <figure aria-label="Your trip as a postcard" className={`relative ${styles.postcard}`}>
          {stamp && <div className="absolute right-6 top-8">{stamp}</div>}
        {/* eslint-disable-next-line @next/next/no-img-element -- our own small drawing */}
        <img key={place?.code ?? "any"} src={place?.picture ?? "/scene/tours.svg"} alt="" width={320} height={220} className={`aspect-[320/200] w-full rounded-md object-cover object-bottom ${styles.write}`} />
        <div className="flex items-start justify-between gap-3 px-2 pb-2 pt-3.5">
          <div className="min-w-0">
            <Words value={trip.destination.trim()} empty="Where to?" className="text-[23px] font-extrabold leading-tight tracking-[-0.02em] text-navy" />
            <p className="mt-0.5 text-sm text-slate-text">{place ? `Near ${place.near}` : "Tell us, and we find the way"}</p>
            {trip.pickup.trim() && <p className="mt-2 text-[15px] font-semibold leading-snug">From {trip.pickup.trim()}</p>}
          </div>
          <div className={`flex-none ${styles.stamp}`}>
            <div className="grid min-h-[74px] w-[88px] place-items-center px-1 py-2 text-center text-[13px] [text-wrap:balance] font-bold leading-tight text-orange-text">
              <span><span className="whitespace-nowrap">{dayText(trip.travelDate) || "Date"}</span><br />{people(trip.passengers)}</span>
            </div>
          </div>
        </div>
      </figure>
    );
  }

  return (
    <figure aria-label="Your ride" className="relative rounded-[20px] bg-white p-5 text-navy-midnight shadow-[0_10px_24px_rgba(11,25,49,0.16)]">
      <div className="grid grid-cols-[20px_1fr] gap-x-3">
        <span aria-hidden="true" className="flex flex-col items-center pt-1.5"><span className="h-3.5 w-3.5 rounded-full border-[3px] border-navy" /><span className="w-0.5 flex-1 bg-[repeating-linear-gradient(#f56600_0_6px,transparent_6px_11px)]" /></span>
        <div className="pb-4"><p className="text-xs text-slate-text">From</p><Words value={trip.pickup.trim()} empty="Where you are" className="text-lg font-extrabold leading-tight text-navy" /></div>
        <span aria-hidden="true" className="flex justify-center pt-1.5"><span className="h-3.5 w-3.5 rounded-[4px] bg-orange" /></span>
        <div><p className="text-xs text-slate-text">To</p><Words value={trip.destination.trim()} empty="Where you are going" className="text-lg font-extrabold leading-tight text-navy" /></div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t-2 border-dashed border-[#c2cedf] pt-3.5">
        <Line label="Pickup">{when || "Choose a time"}</Line>
        <Line label="Riding">{people(trip.passengers)}</Line>
        {trip.name.trim() && <Line label="Name">{trip.name.trim()}</Line>}
      </dl>
      {stamp && <div className="mt-3 flex justify-end">{stamp}</div>}
    </figure>
  );
}
