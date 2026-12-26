import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { AdminTrip } from "@/lib/adminTrips";
import { shortPlace } from "@/lib/ambassadorEarnings";
import { count, Tag, type Tone } from "@/app/components/portal/look";

const WHERE: Record<AdminTrip["status"], { tone: Tone; text: string } | null> = {
  on_sale: null,
  stopped: { tone: "wait", text: "Sales stopped" },
  boarding: { tone: "good", text: "Boarding" },
  on_road: { tone: "good", text: "On the road" },
  arrived: { tone: "good", text: "Arrived" },
  done: { tone: "plain", text: "Finished" },
  cancelled: { tone: "bad", text: "Cancelled" },
};

/** How full a bus is: paid or sold at the office, not paid yet, kept for the office, free. */
export function SeatBar({ trip, dark = false }: { trip: AdminTrip; dark?: boolean }) {
  if (!trip.capacity) return null;
  const part = (n: number) => ({ width: `${Math.min(100, (n / trip.capacity!) * 100)}%` });
  return (
    <span aria-hidden="true" className={`flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full ${dark ? "bg-white/15" : "bg-[#dfe7f2]"}`}>
      {trip.paid + trip.officeSold > 0 && <span className={dark ? "bg-[#7fb2ff]" : "bg-[#2a5bb8]"} style={part(trip.paid + trip.officeSold)} />}
      {trip.booked - trip.paid > 0 && <span className="bg-orange" style={part(trip.booked - trip.paid)} />}
      {trip.officeKept > 0 && <span className="bg-[#8da2c2]" style={part(trip.officeKept)} />}
    </span>
  );
}

export const takenSeats = (trip: AdminTrip) => trip.booked + trip.officeSold;

/** The seats of a trip in words, with the office seats named. */
export function seatWords(trip: AdminTrip): string {
  const unpaid = trip.booked - trip.paid;
  return [
    unpaid > 0 && `${unpaid} not paid`,
    trip.officeSold > 0 && `${trip.officeSold} sold at the office`,
    trip.officeKept > 0 && `${trip.officeKept} kept for the office`,
  ].filter(Boolean).join(", ");
}

/**
 * Trips of one day, like the board at a bus station: the time first, then the
 * road, the company and how full the bus is.
 */
export default function TripBoard({ trips, dark = false }: { trips: AdminTrip[]; dark?: boolean }) {
  return (
    <ul>
      {trips.map((trip) => {
        const where = WHERE[trip.status];
        const words = seatWords(trip);
        const off = trip.status === "cancelled";
        return (
          <li key={trip.key} className={`border-t first:border-0 ${dark ? "border-white/12" : "border-[#e6ebf3]"}`}>
            <Link href={`/admin/trips/${encodeURIComponent(trip.key)}`} className={`grid grid-cols-[68px_minmax(0,1fr)_20px] items-center gap-x-3 gap-y-2 px-4 py-3.5 transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange sm:px-6 ${dark ? "hover:bg-white/5" : "hover:bg-[#f4f8fd] md:grid-cols-[76px_minmax(0,1.5fr)_minmax(0,1fr)_20px] md:gap-x-5"}`}>
              <span className={`text-[23px] font-extrabold leading-none tracking-[-0.03em] tabular-nums ${off ? "line-through opacity-60" : ""} ${dark ? "text-orange-bright" : "text-navy"}`}>{trip.time ?? <span className="block text-sm font-bold leading-tight tracking-normal">{trip.bus ? "No time" : "No bus"}</span>}</span>
              <span className="min-w-0">
                <span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{trip.from ? `${shortPlace(trip.from)} to ${shortPlace(trip.to)}` : shortPlace(trip.to)}</span>
                <span className={`block text-sm leading-snug ${dark ? "text-[#b9c8df]" : "text-slate-text"}`}>{[trip.company.name, trip.busName].filter(Boolean).join(", ")}{trip.company.test && <span className={`font-bold ${dark ? "text-white" : "text-orange-text"}`}> (test)</span>}</span>
              </span>
              <ChevronRight size={20} aria-hidden="true" className={`flex-none ${dark ? "text-[#8fa3c3]" : "text-[#8da2c2] md:order-last"}`} />
              <span className={`col-start-2 grid gap-1.5 ${dark ? "" : "md:col-start-auto"}`}>
                {!off && trip.capacity !== null && <SeatBar trip={trip} dark={dark} />}
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  {!off && <span className="text-[15px] font-bold tabular-nums">{trip.capacity !== null ? `${takenSeats(trip)} of ${trip.capacity} seats` : count(trip.booked, "seat")}</span>}
                  {where && <Tag tone={where.tone}>{where.text}</Tag>}
                  {!off && words && <span className={`text-sm leading-snug ${dark ? "text-[#b9c8df]" : "text-slate-text"}`}>{words}</span>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
