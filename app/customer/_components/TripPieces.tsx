import Link from "next/link";
import { ChevronRight } from "lucide-react";
import TripTicket, { TicketField, TripLine, shortPlace } from "@/app/components/booking/TripTicket";
import { primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { fareIsPaid, money, tripDate, tripIsConfirmed, tripPlaces, tripState, type CustomerTrip, type TripTone } from "@/lib/customerTrips";

const TONES: Record<TripTone, string> = {
  good: "bg-[#e6f4ec] text-[#0f6b38]",
  wait: "bg-orange-soft text-orange-text",
  bad: "bg-red-100 text-red-800",
  plain: "bg-[#e4ecf7] text-navy",
};

export function TripBadge({ trip, today }: { trip: CustomerTrip; today: string }) {
  const { label, tone } = tripState(trip, today);
  return <span className={`flex-none rounded-full px-3 py-1 text-[13px] font-bold ${TONES[tone]}`}>{label}</span>;
}

const payLink = (trip: CustomerTrip) => `/payment?bookingId=${encodeURIComponent(trip.bookingId ?? "")}`;
export const tripLink = (trip: CustomerTrip) => `/customer/bookings/${encodeURIComponent(trip.bookingId ?? "")}`;

export function fareText(trip: CustomerTrip): string {
  if (fareIsPaid(trip)) return "Paid";
  const total = trip.fare ? money(trip.fare * (trip.seats || 1)) : "";
  return total ? `${total} to pay` : "Not paid yet";
}

/** The one thing to do next with a trip. */
export function TripActions({ trip, upcoming, details = false }: { trip: CustomerTrip; upcoming: boolean; details?: boolean }) {
  const { from, to } = tripPlaces(trip);
  const confirmed = tripIsConfirmed(trip);
  const again = `/trips?${new URLSearchParams({ ...(from ? { from } : {}), to }).toString()}`;
  return (
    <div className="grid gap-2.5 sm:grid-flow-col sm:auto-cols-fr">
      {!upcoming ? (
        <Link href={again} className={primaryButton}>Book this road again</Link>
      ) : !confirmed ? (
        <Link href={payLink(trip)} className={primaryButton}>{`Pay ${money(trip.bookingFeeAmount)} to keep ${(trip.seats || 1) > 1 ? "these seats" : "this seat"}`}</Link>
      ) : (
        <>
          {trip.ticketCode && <Link href={`/t/${trip.ticketCode}`} className={primaryButton}>Open my ticket</Link>}
          {!fareIsPaid(trip) && <Link href={payLink(trip)} className={secondaryButton}>Pay the fare</Link>}
        </>
      )}
      {details && <Link href={tripLink(trip)} className={secondaryButton}>See details</Link>}
    </div>
  );
}

export function TripCard({ trip, today, upcoming, details = false }: { trip: CustomerTrip; today: string; upcoming: boolean; details?: boolean }) {
  const { from, to } = tripPlaces(trip);
  const seats = trip.seats || 1;
  return (
    <TripTicket
      operator={trip.operatorName ? { name: trip.operatorName } : null}
      corner={<span className="ml-auto"><TripBadge trip={trip} today={today} /></span>}
      top={
        <>
          <TripLine from={from} to={to} departs={null} large />
          <p className="mt-2 text-[15px] font-semibold text-slate-text">{tripDate(trip.travelDate, true)}</p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
            <TicketField label="Leaves" value={trip.departureTime} empty="We will SMS the time" />
            <TicketField label={seats === 1 ? "Seat" : "Seats"} value={trip.seatNumbers?.length ? trip.seatNumbers.join(", ") : `${seats} ${seats === 1 ? "seat" : "seats"}`} />
            {(trip.pickup || trip.location) && <TicketField label="Get on at" value={trip.pickup || trip.location} />}
            {!["Cancelled", "Expired"].includes(trip.status ?? "") && <TicketField label="Bus fare" value={fareText(trip)} />}
          </dl>
        </>
      }
    >
      <TripActions trip={trip} upcoming={upcoming} details={details} />
      <p className="mt-3 text-center text-sm text-slate-text">Booking {trip.bookingId}</p>
    </TripTicket>
  );
}

export function TripRow({ trip, today }: { trip: CustomerTrip; today: string }) {
  const { from, to } = tripPlaces(trip);
  return (
    <li>
      <Link href={tripLink(trip)} className="flex min-h-16 items-center gap-3 px-5 py-3 transition hover:bg-[#f4f8fd] sm:px-6">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold leading-snug">{from ? `${shortPlace(from)} to ${shortPlace(to)}` : shortPlace(to)}</span>
          <span className="block text-sm leading-snug text-slate-text">{[tripDate(trip.travelDate), trip.departureTime].filter(Boolean).join(", ")}</span>
        </span>
        <TripBadge trip={trip} today={today} />
        <ChevronRight size={18} className="flex-none text-[#8da2c2]" aria-hidden="true" />
      </Link>
    </li>
  );
}
