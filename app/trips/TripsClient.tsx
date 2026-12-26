"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCalendar, IconCheck, IconChevronRight, IconSearch, IconWhatsApp } from "../components/Icon";
import { planTrip } from "@/lib/places";
import { formatMwk } from "@/lib/currency";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import type { ActiveRoute } from "@/lib/routesClient";
import type { ActiveUniversity } from "@/lib/universitiesClient";
import { lookupBuses, lookupRoutes, malawiToday, resolveTrip } from "@/lib/tripLookup";
import BusCard from "./BusCard";
import JourneyBand from "../components/booking/JourneyBand";
import PlacesPair from "../components/booking/PlacesPair";
import { panel, primaryButton } from "../components/booking/styles";
import {
  buildBookHref,
  busHighlights,
  dateWindow,
  formatTripDate,
  passengersLabel,
  sortBuses,
  type BusOption,
  type BusSort,
} from "@/lib/tripSearch";

type TripsClientProps = {
  initialFrom: string;
  initialTo: string;
  initialDate: string;
  initialSeats: number;
  universities: ActiveUniversity[];
};

type SearchedTrip = { from: string; to: string; date: string; seats: number };

const SEAT_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export default function TripsClient({ initialFrom, initialTo, initialDate, initialSeats, universities }: TripsClientProps) {
  const router = useRouter();
  const universityNames = useMemo(() => universities.map((university) => university.name), [universities]);
  const today = malawiToday();
  const startDate = initialDate && initialDate >= today ? initialDate : today;

  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [travelDate, setTravelDate] = useState(startDate);
  const [seats, setSeats] = useState(initialSeats);
  const [searched, setSearched] = useState<SearchedTrip | null>(
    planTrip(initialFrom, initialTo, universityNames).kind !== "invalid"
      ? { from: initialFrom, to: initialTo, date: startDate, seats: initialSeats }
      : null
  );
  const [editing, setEditing] = useState(false);
  const [sort, setSort] = useState<BusSort>("earliest");

  const plan = planTrip(from, to, universityNames);
  const searchReady = plan.kind !== "invalid";

  // The resolved trip only changes when a search is made.
  const tripKey = searched ? `${searched.from}|${searched.to}` : "";
  const trip = useMemo(
    () => (searched ? resolveTrip(searched.from, searched.to, universities) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tripKey, universities]
  );

  // Routes for the trip. Results are stored with the key they answer, so a
  // stale answer is never shown for a newer search (null = still loading).
  const [routeResult, setRouteResult] = useState<{ key: string; routes: ActiveRoute[] } | null>(null);
  useEffect(() => {
    if (!trip) return;
    let cancelled = false;
    lookupRoutes(trip).then((routes) => {
      if (!cancelled) setRouteResult({ key: tripKey, routes });
    });
    return () => {
      cancelled = true;
    };
  }, [trip, tripKey]);
  const routes = routeResult?.key === tripKey ? routeResult.routes : null;

  const busKey = routes && searched ? `${tripKey}|${searched.date}` : "";
  const [busResult, setBusResult] = useState<{ key: string; buses: BusOption[] } | null>(null);
  useEffect(() => {
    if (!routes || !searched || !trip) return;
    let cancelled = false;
    lookupBuses(routes.map((route) => route.id), searched.date, trip).then((buses) => {
      if (!cancelled) setBusResult({ key: busKey, buses });
    });
    return () => {
      cancelled = true;
    };
    // busKey captures routes + date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busKey]);
  const buses = busResult?.key === busKey ? busResult.buses : null;

  const loading = Boolean(searched && trip && (routes === null || (routes.length > 0 && buses === null)));
  const routeById = useMemo(() => new Map((routes ?? []).map((route) => [route.id, route])), [routes]);
  const sortedBuses = useMemo(() => sortBuses(buses ?? [], sort), [buses, sort]);
  const highlights = useMemo(() => busHighlights(buses ?? []), [buses]);

  const syncUrl = (next: SearchedTrip) => {
    const params = new URLSearchParams({ from: next.from, to: next.to, date: next.date, seats: String(next.seats) });
    router.replace(`/trips?${params.toString()}`, { scroll: false });
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!searchReady) return;
    const next = { from, to, date: travelDate || today, seats };
    setSearched(next);
    setEditing(false);
    syncUrl(next);
  };

  const pickDate = (date: string) => {
    if (!searched) return;
    const next = { ...searched, date };
    setTravelDate(date);
    setSearched(next);
    syncUrl(next);
  };

  const showForm = !searched || editing;

  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight">
      <JourneyBand
        step={1}
        title={!searched ? "Bus tickets" : editing ? "Change your search" : `${searched.from} to ${searched.to}`}
        subtitle={searched && !editing ? `${formatTripDate(searched.date)}, ${passengersLabel(searched.seats)}` : "Any town in Malawi, or a university campus."}
        back={{ href: "/", label: "Back to home" }}
        action={
          searched ? (
            <button
              type="button"
              onClick={() => setEditing(!editing)}
              aria-expanded={editing}
              className="min-h-11 flex-none rounded-xl bg-white/15 px-4 text-sm font-bold transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white lg:hidden"
            >
              {editing ? "Close" : "Edit"}
            </button>
          ) : null
        }
      />
      <section aria-label="Search" className={showForm ? "" : "hidden lg:block"}>
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-8 lg:pt-6">
          <form
            onSubmit={handleSearch}
            className="grid gap-3 rounded-[20px] bg-white p-4 text-slate-900 shadow-[0_4px_14px_rgba(11,25,49,0.07)] lg:grid-cols-[1fr_11rem_7rem_auto] lg:items-end"
          >
            <PlacesPair wide from={from} to={to} onFrom={setFrom} onTo={setTo} universities={universityNames} />
            <div className="grid grid-cols-2 gap-3 lg:contents">
              <label className="block text-[13px] font-semibold text-slate-text">
                <span className="mb-1 block">Date</span>
                <input className="template-input h-[52px]" type="date" min={today} value={travelDate} onChange={(event) => setTravelDate(event.target.value)} />
              </label>
              <label className="block text-[13px] font-semibold text-slate-text">
                <span className="mb-1 block">Passengers</span>
                <select className="template-input h-[52px]" value={seats} onChange={(event) => setSeats(Number(event.target.value))}>
                  {SEAT_CHOICES.map((count) => (
                    <option key={count} value={count}>{count}</option>
                  ))}
                </select>
              </label>
            </div>
            <button
              type="submit"
              disabled={!searchReady}
              className={`${primaryButton} disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100`}
            >
              <IconSearch className="h-4 w-4" />
              Search buses
            </button>
            {!searchReady && from && to && plan.kind === "invalid" && (
              <p className="text-sm font-semibold text-red-700 lg:col-span-4" aria-live="polite">{plan.reason}</p>
            )}
          </form>
        </div>
      </section>

      {searched && trip && (
        <>
          <DateStrip selected={searched.date} today={today} onPick={pickDate} />

          <div className="mx-auto max-w-3xl px-4 pt-5 sm:px-8">
            {loading && <ResultsSkeleton />}

            {!loading && buses && buses.length > 0 && (
              <section aria-label="Buses">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold leading-tight tracking-[-0.01em] text-navy">
                    {buses.length} bus{buses.length === 1 ? "" : "es"} {buses.some((bus) => bus.journey && !bus.journey.whole) ? `go${buses.length === 1 ? "es" : ""} your way` : `on ${formatTripDate(searched.date)}`}
                  </h2>
                  <div className="flex gap-2" role="group" aria-label="Sort buses">
                    {(["earliest", "cheapest"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={sort === option}
                        onClick={() => setSort(option)}
                        className={`min-h-11 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-orange ${
                          sort === option ? "bg-navy text-white" : "bg-white text-navy hover:bg-[#e4ecf7]"
                        }`}
                      >
                        {option === "earliest" ? "Earliest" : "Cheapest"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4">
                  {sortedBuses.map((bus) => (
                    <BusCard
                      key={`${bus.departureId}|${tripKey}`}
                      bus={bus}
                      pickup={routeById.get(bus.routeId)?.pickupLabel ?? null}
                      tag={highlights.get(bus.departureId)}
                      search={searched}
                    />
                  ))}
                </div>
              </section>
            )}

            {!loading && routes && routes.length > 0 && buses && buses.length === 0 && (
              <RoutesWithoutTimes routes={routes} trip={searched} />
            )}

            {!loading && routes && routes.length === 0 && <NoBusesYet trip={searched} />}

            {!loading && (
              <a
                href={buildWhatsAppLink(`Hello Travel With Hawkins, I need a bus from ${searched.from} to ${searched.to} on ${formatTripDate(searched.date)}.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex min-h-16 items-center gap-3 rounded-[20px] bg-white p-4 text-[15px] shadow-[0_4px_14px_rgba(11,25,49,0.07)] transition hover:bg-[#fbfcfe]"
              >
                <IconWhatsApp className="h-6 w-6 shrink-0 text-[#168C4B]" />
                <span>
                  Need a bus at another time? <span className="font-semibold text-navy underline">Ask us on WhatsApp</span>
                </span>
              </a>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function DateStrip({ selected, today, onPick }: { selected: string; today: string; onPick: (date: string) => void }) {
  const dates = dateWindow(selected, today);
  return (
    <nav aria-label="Travel date">
      <div className="mx-auto flex max-w-3xl gap-2 overflow-x-auto px-4 pt-4 [scrollbar-width:none] sm:px-8">
        {dates.map((date) => {
          const [weekday, dayMonth] = formatTripDate(date, "parts").split("|");
          const active = date === selected;
          return (
            <button
              key={date}
              type="button"
              onClick={() => onPick(date)}
              aria-current={active ? "date" : undefined}
              className={`min-w-[4.6rem] shrink-0 rounded-xl px-3 py-2 text-center text-[15px] leading-snug transition focus-visible:outline-2 focus-visible:outline-orange ${
                active ? "bg-navy text-white" : "bg-white text-navy-midnight hover:bg-[#e4ecf7]"
              }`}
            >
              <span className={`block text-[13px] ${active ? "text-white/85" : "text-slate-text"}`}>{date === today ? "Today" : weekday}</span>
              <span className="block font-bold">{dayMonth}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function RoutesWithoutTimes({ routes, trip }: { routes: ActiveRoute[]; trip: SearchedTrip }) {
  return (
    <section aria-label="Bus companies on this route">
      <h2 className="text-lg font-extrabold leading-tight text-navy">No departure times listed for {formatTripDate(trip.date)}</h2>
      <p className="mt-1 text-sm text-slate-text">
        You can still book. The bus company confirms your bus and departure time by SMS before you travel.
      </p>
      <div className="mt-4 grid gap-3">
        {routes.map((route) => (
          <article key={route.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-white p-5 shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
            <div className="min-w-0">
              <p className="font-bold text-slate-900">{route.operatorName || "Travel With Hawkins partner"}</p>
              {route.segment ? (
                <p className="text-sm text-slate-text">Get on at {route.segment.boardingLabel}. The bus runs from {route.segment.routeFrom} to {route.segment.routeTo}.</p>
              ) : (
                route.pickupLabel && <p className="text-sm text-slate-text">Pickup: {route.pickupLabel}</p>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-lg font-extrabold">{route.fare > 0 ? formatMwk(route.fare) : "Fare on request"}</p>
                {route.fare > 0 && <p className="text-xs text-slate-text">per seat</p>}
              </div>
              <Link
                href={buildBookHref({ ...trip, routeId: route.id })}
                className={primaryButton}
              >
                Book
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function NoBusesYet({ trip }: { trip: SearchedTrip }) {
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!phone.trim()) return setError("Please enter your phone number.");
    setState("sending");
    try {
      const res = await fetch("/api/route-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: trip.from, destination: trip.to, phone: phone.trim(), travelDate: trip.date }),
      });
      const json = await res.json();
      if (json?.success) return setState("done");
      setError(String(json?.error || "We couldn't save your number. Please try again."));
    } catch {
      setError("Network error. Please check your connection and try again.");
    }
    setState("idle");
  };

  return (
    <section aria-label="No buses yet">
      <div className={panel}>
        <h2 className="text-xl font-extrabold leading-tight tracking-[-0.01em] text-navy">No bus on this road yet</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-text">
          Bus companies are joining Travel With Hawkins. Leave your number and we&apos;ll text you as soon as a bus from {trip.from} to {trip.to} can be booked.
        </p>

        {state === "done" ? (
          <p className="mt-5 flex items-start gap-2 rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-700" role="status">
            <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
            Thanks — we&apos;ll text {phone.trim()} when this trip can be booked.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block text-sm font-semibold text-slate-700">
              <span className="mb-1 block">Phone number</span>
              <span className="flex overflow-hidden rounded-xl border-[1.5px] border-[#b9c5d8] bg-white focus-within:border-orange">
                <span className="grid place-items-center bg-slate-50 px-3 text-sm text-slate-text">+265</span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="991 234 567"
                  className="min-h-12 w-full px-3 text-sm outline-none"
                />
              </span>
            </label>
            <button
              type="submit"
              disabled={state === "sending"}
              className={primaryButton}
            >
              {state === "sending" ? "Saving…" : "Text me when a bus is listed"}
            </button>
            {error && <p className="text-sm font-semibold text-red-700 sm:col-span-2" role="alert">{error}</p>}
          </form>
        )}
      </div>

      <h3 className="mt-6 text-lg font-extrabold leading-tight text-navy">Need to travel on {formatTripDate(trip.date)}?</h3>
      <div className="mt-3 grid gap-3">
        <Link href={buildBookHref(trip)} className="flex min-h-16 items-center gap-3 rounded-[20px] bg-white p-4 shadow-[0_4px_14px_rgba(11,25,49,0.07)] transition hover:bg-[#fbfcfe]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange/15 text-orange-text">
            <IconCalendar className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Send a booking request</span>
            <span className="block text-sm text-slate-text">We look for a bus for you and confirm by SMS.</span>
          </span>
          <IconChevronRight className="h-4 w-4 text-slate-text" />
        </Link>
      </div>
    </section>
  );
}

function ResultsSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Looking for buses">
      {[0, 1, 2].map((index) => (
        <div key={index} className="h-52 animate-pulse rounded-[20px] bg-white" />
      ))}
    </div>
  );
}
