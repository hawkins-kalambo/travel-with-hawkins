"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Phone } from "lucide-react";
import { authFetch } from "@/lib/auth";
import type { BookingRecord } from "@/lib/bookingTypes";
import { fieldInput, secondaryButton } from "@/app/components/booking/styles";
import { Choice, count, dayName, Panel, Say, Tag, toWords, today, Waiting } from "./look";
import { payment } from "./TripPage";

type Booking = BookingRecord & { serviceType?: string; routeName?: string | null };
type When = "coming" | "past" | "cancelled";
const AT_ONCE = 25;
const SERVICE: Record<string, string> = { taxi: "Airport and taxi", car_hire: "Car hire" };

/** Everyone who booked with this company, found by name, phone or booking number. */
export default function PassengersTab({ onOpenTrip }: { onOpenTrip: (id: string) => void }) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState("");
  const [when, setWhen] = useState<When>("coming");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(AT_ONCE);

  useEffect(() => {
    const id = window.setTimeout(async () => {
      try {
        const result = await (await authFetch("/api/operators/bookings")).json();
        if (result.success) setBookings(result.bookings);
        else setError(result.error || "We could not load your passengers");
      } catch {
        setError("We could not reach the server. Check your connection.");
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const sorted = useMemo(() => {
    const now = today();
    const kind = (b: Booking): When => (b.status === "Cancelled" || b.status === "Expired" ? "cancelled" : (b.travelDate ?? "") >= now ? "coming" : "past");
    const words = search.trim().toLowerCase();
    const digits = words.replace(/\D/g, "").replace(/^(265|0)/, "");
    return (bookings ?? [])
      .filter((b) => (words ? `${b.name} ${b.bookingId}`.toLowerCase().includes(words) || (digits.length > 3 && (b.phone ?? "").replace(/\D/g, "").includes(digits)) : kind(b) === when))
      .sort((a, b) => (when === "coming" && !words ? 1 : -1) * (a.travelDate ?? "").localeCompare(b.travelDate ?? ""));
  }, [bookings, search, when]);

  if (error) return <Say tone="bad">{error}</Say>;
  return (
    <Panel>
      <div className="grid gap-3 lg:grid-cols-[1fr_1.2fr]">
        <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setShown(AT_ONCE); }} placeholder="Name, phone or booking number" aria-label="Find a passenger" className={fieldInput} />
        <Choice label="Which bookings" value={when} onChange={(value) => { setWhen(value); setSearch(""); setShown(AT_ONCE); }} options={[{ value: "coming", label: "Coming" }, { value: "past", label: "Past" }, { value: "cancelled", label: "Cancelled" }]} />
      </div>
      {!bookings ? (
        <Waiting>Loading passengers</Waiting>
      ) : sorted.length === 0 ? (
        <p className="py-8 text-center text-[15px] text-slate-text">{search.trim() ? "Nobody by that name, phone or number." : when === "coming" ? "No bookings yet. They show here as soon as someone books." : "Nothing here."}</p>
      ) : (
        <>
          <p className="mt-4 text-[15px] text-slate-text">{count(sorted.length, "booking")}</p>
          <ul className="divide-y divide-[#e6ebf3]">
            {sorted.slice(0, shown).map((b) => {
              const pay = payment(b);
              const trip = b.departureId;
              return (
                <li key={b.bookingId} className="flex items-center gap-3 py-3.5">
                  <div className="grid min-w-0 flex-1 gap-x-5 gap-y-1.5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_170px] sm:items-center">
                    <div className="min-w-0">
                      <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{b.name}</p>
                      <p className="text-sm text-slate-text">{b.bookingId}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{toWords(b.destination ?? b.routeName ?? "")}</p>
                      <p className="text-sm text-slate-text">{b.travelDate ? dayName(b.travelDate) : "No day"}, {SERVICE[b.serviceType ?? ""] ?? count(b.seats ?? 1, "seat")}</p>
                    </div>
                    <div className="sm:text-right"><Tag tone={pay.tone}>{pay.text}</Tag></div>
                  </div>
                  <div className="flex flex-none items-center">
                    {b.phone && <a href={`tel:${b.phone}`} aria-label={`Call ${b.name}`} className="grid h-11 w-11 place-items-center rounded-full text-navy transition hover:bg-[#eef3fa]"><Phone size={20} aria-hidden="true" /></a>}
                    {trip && <button type="button" onClick={() => onOpenTrip(trip)} aria-label={`Open the trip of ${b.name}`} className="grid h-11 w-11 place-items-center rounded-full text-navy transition hover:bg-[#eef3fa]"><ChevronRight size={22} aria-hidden="true" /></button>}
                  </div>
                </li>
              );
            })}
          </ul>
          {sorted.length > shown && <button type="button" onClick={() => setShown((n) => n + AT_ONCE)} className={`${secondaryButton} mt-3 w-full sm:w-auto`}>Show more</button>}
        </>
      )}
    </Panel>
  );
}
