"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconBus, IconCalendar, IconCheck, IconChevronRight, IconSearch, IconWhatsApp } from "../components/Icon";
import PlaceSelect from "../components/PlaceSelect";
import { planTrip } from "@/lib/places";
import { formatMwk } from "@/lib/currency";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import type { ActiveRoute } from "@/lib/routesClient";
import type { ActiveUniversity } from "@/lib/universitiesClient";
import { lookupBuses, lookupRoutes, malawiToday, resolveTrip } from "@/lib/tripLookup";
import OperatorStars from "../components/OperatorStars";
import {
  buildBookHref,
  busHighlights,
  dateWindow,
  formatTripDate,
  passengersLabel,
  seatsLeftLabel,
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
    if (!routes || !searched) return;
    let cancelled = false;
    lookupBuses(routes.map((route) => route.id), searched.date).then((buses) => {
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

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  const showForm = !searched || editing;

  return (
    <main className="min-h-screen bg-off-white pb-16 text-slate-900">
      {/* Trip bar */}
      <section className="bg-navy text-white">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-8 sm:py-6">
          {searched && !editing && (
            <div className="flex items-center gap-3 lg:hidden">
              <Link href="/" aria-label="Back to home" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/10">
                <IconChevronRight className="h-5 w-5 rotate-180" />
              </Link>
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-lg font-bold">
                  {searched.from} → {searched.to}
                </h1>
                <p className="text-sm text-white/80">
                  {formatTripDate(searched.date)} · {passengersLabel(searched.seats)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded-full border border-white/40 px-4 py-2 text-sm font-semibold hover:bg-white/10"
              >
                Edit
              </button>
            </div>
          )}

          {!searched && (
            <div className="mb-4">
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Bus tickets</h1>
              <p className="mt-1 text-sm text-white/80">Choose where you&apos;re going — any town in Malawi, or a university campus.</p>
            </div>
          )}

          <form
            onSubmit={handleSearch}
            className={`${showForm ? "grid" : "hidden lg:grid"} gap-3 rounded-2xl bg-white p-3 text-slate-900 shadow-lg lg:grid-cols-[1fr_1fr_0.8fr_0.6fr_auto] lg:items-end`}
          >
            <label className="block text-xs font-semibold text-slate-text">
              <span className="mb-1 block">From</span>
              <PlaceSelect required value={from} onChange={setFrom} universities={universityNames} placeholder="Leaving from" />
            </label>
            <label className="block text-xs font-semibold text-slate-text">
              <span className="mb-1 flex items-center justify-between">
                To
                <button type="button" onClick={swap} className="text-xs font-bold text-navy hover:underline">
                  ⇄ Swap
                </button>
              </span>
              <PlaceSelect required value={to} onChange={setTo} universities={universityNames} placeholder="Going to" exclude={from} />
            </label>
            <div className="grid grid-cols-2 gap-3 lg:contents">
              <label className="block text-xs font-semibold text-slate-text">
                <span className="mb-1 block">Date</span>
                <input className="template-input" type="date" min={today} value={travelDate} onChange={(event) => setTravelDate(event.target.value)} />
              </label>
              <label className="block text-xs font-semibold text-slate-text">
                <span className="mb-1 block">Passengers</span>
                <select className="template-input" value={seats} onChange={(event) => setSeats(Number(event.target.value))}>
                  {SEAT_CHOICES.map((count) => (
                    <option key={count} value={count}>{count}</option>
                  ))}
                </select>
              </label>
            </div>
            <button
              type="submit"
              disabled={!searchReady}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-orange px-6 text-sm font-bold text-navy transition hover:bg-orange-bright disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <IconSearch className="h-4 w-4" />
              Search buses
            </button>
            {!searchReady && from && to && plan.kind === "invalid" && (
              <p className="text-sm font-semibold text-red-700 lg:col-span-5" aria-live="polite">{plan.reason}</p>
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
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-text">
                    {buses.length} bus{buses.length === 1 ? "" : "es"} on {formatTripDate(searched.date)} · price per seat
                  </p>
                  <div className="flex gap-2" role="group" aria-label="Sort buses">
                    {(["earliest", "cheapest"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={sort === option}
                        onClick={() => setSort(option)}
                        className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                          sort === option ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-700 hover:border-navy"
                        }`}
                      >
                        {option === "earliest" ? "Earliest" : "Cheapest"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3">
                  {sortedBuses.map((bus) => (
                    <BusCard
                      key={bus.departureId}
                      bus={bus}
                      pickup={routeById.get(bus.routeId)?.pickupLabel ?? null}
                      tag={highlights.get(bus.departureId)}
                      seatsWanted={searched.seats}
                      href={buildBookHref({ ...searched, routeId: bus.routeId, departureId: bus.departureId })}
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
                className="mt-5 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm hover:border-navy"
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
    <nav aria-label="Travel date" className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-3xl gap-2 overflow-x-auto px-4 py-3 sm:px-8">
        {dates.map((date) => {
          const [weekday, dayMonth] = formatTripDate(date, "parts").split("|");
          const active = date === selected;
          return (
            <button
              key={date}
              type="button"
              onClick={() => onPick(date)}
              aria-current={active ? "date" : undefined}
              className={`min-w-[4.5rem] shrink-0 rounded-xl border px-3 py-2 text-center text-sm transition ${
                active ? "border-navy bg-navy text-white" : "border-slate-200 bg-white text-slate-700 hover:border-navy"
              }`}
            >
              <span className="block text-xs font-medium opacity-80">{date === today ? "Today" : weekday}</span>
              <span className="block font-bold">{dayMonth}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function BusCard({
  bus,
  pickup,
  tag,
  seatsWanted,
  href,
}: {
  bus: BusOption;
  pickup: string | null;
  tag?: "Earliest" | "Cheapest";
  seatsWanted: number;
  href: string;
}) {
  const tooFew = bus.available && bus.seatsLeft < seatsWanted;
  const vehicleLine = [bus.vehicle?.name, ...(bus.vehicle?.features ?? []).slice(0, 1)].filter(Boolean).join(" · ");
  const seatTone = !bus.available ? "text-slate-text" : bus.seatsLeft <= 5 ? "font-semibold text-amber-700" : "text-green-700";

  return (
    <article className={`rounded-2xl border bg-white p-4 shadow-sm sm:p-5 ${bus.available ? "border-slate-200" : "border-slate-200 opacity-70"}`}>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-6">
          <p className="text-2xl font-extrabold tracking-tight text-navy sm:w-20">{bus.departureTime}</p>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 font-bold text-slate-900">
              {bus.operator.name}
              <OperatorStars rating={bus.operator.rating} />
            </p>
            {vehicleLine && <p className="text-sm text-slate-text">{vehicleLine}</p>}
          </div>
        </div>
        <div className="shrink-0 text-right">
          {tag && (
            <span className={`mb-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${tag === "Earliest" ? "bg-sky-100 text-navy" : "bg-orange/15 text-orange-text"}`}>
              {tag}
            </span>
          )}
          <p className="text-lg font-extrabold text-slate-900">{bus.fare > 0 ? formatMwk(bus.fare) : "Fare on request"}</p>
          {bus.fare > 0 && <p className="text-xs text-slate-text">per seat</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm">
        <div className="min-w-0">
          {pickup && <p className="text-slate-text">Pickup: {pickup}</p>}
          <p className={seatTone}>{tooFew ? `Only ${bus.seatsLeft} left — fewer than you need` : seatsLeftLabel(bus)}</p>
        </div>
        {bus.available && !tooFew ? (
          <Link href={href} className="rounded-lg bg-orange px-5 py-2.5 text-sm font-bold text-navy transition hover:bg-orange-bright">
            Select
          </Link>
        ) : (
          <span className="text-sm font-semibold text-slate-text">{bus.available ? "Not enough seats" : "Full"}</span>
        )}
      </div>
    </article>
  );
}

function RoutesWithoutTimes({ routes, trip }: { routes: ActiveRoute[]; trip: SearchedTrip }) {
  return (
    <section aria-label="Bus companies on this route">
      <h2 className="text-lg font-bold text-slate-900">No departure times listed for {formatTripDate(trip.date)}</h2>
      <p className="mt-1 text-sm text-slate-text">
        You can still book. The bus company confirms your bus and departure time by SMS before you travel.
      </p>
      <div className="mt-4 grid gap-3">
        {routes.map((route) => (
          <article key={route.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="min-w-0">
              <p className="font-bold text-slate-900">{route.operatorName || "Travel With Hawkins partner"}</p>
              {route.pickupLabel && <p className="text-sm text-slate-text">Pickup: {route.pickupLabel}</p>}
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-lg font-extrabold">{route.fare > 0 ? formatMwk(route.fare) : "Fare on request"}</p>
                {route.fare > 0 && <p className="text-xs text-slate-text">per seat</p>}
              </div>
              <Link
                href={buildBookHref({ ...trip, routeId: route.id })}
                className="rounded-lg bg-orange px-5 py-2.5 text-sm font-bold text-navy transition hover:bg-orange-bright"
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
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-sky-50 text-navy">
          <IconBus className="h-6 w-6" />
        </span>
        <h2 className="mt-4 text-xl font-bold text-slate-900">No buses listed on this route yet</h2>
        <p className="mt-2 text-sm leading-6 text-slate-text">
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
              <span className="flex overflow-hidden rounded-md border border-[#d8e3ee] bg-white focus-within:border-orange">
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
              className="min-h-12 rounded-lg bg-orange px-5 text-sm font-bold text-navy transition hover:bg-orange-bright disabled:opacity-60"
            >
              {state === "sending" ? "Saving…" : "Text me when a bus is listed"}
            </button>
            {error && <p className="text-sm font-semibold text-red-700 sm:col-span-2" role="alert">{error}</p>}
          </form>
        )}
      </div>

      <h3 className="mt-6 text-base font-bold text-slate-900">Need to travel on {formatTripDate(trip.date)}?</h3>
      <div className="mt-3 grid gap-3">
        <Link href={buildBookHref(trip)} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-navy">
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
        <div key={index} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ))}
    </div>
  );
}
