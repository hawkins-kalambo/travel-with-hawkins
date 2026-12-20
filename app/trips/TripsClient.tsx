"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconRoute, IconSearch } from "../components/Icon";
import PlaceSelect from "../components/PlaceSelect";
import { planTrip } from "@/lib/places";

type TripsClientProps = {
  initialFrom: string;
  initialTo: string;
  initialDate: string;
  initialSeats: number;
  universities: string[];
};

type SearchedTrip = {
  from: string;
  to: string;
  date: string;
  seats: number;
};

export default function TripsClient({ initialFrom, initialTo, initialDate, initialSeats, universities }: TripsClientProps) {
  const router = useRouter();
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [travelDate, setTravelDate] = useState(initialDate);
  const [seats, setSeats] = useState(initialSeats);
  const initialPlan = planTrip(initialFrom, initialTo, universities);
  const [searchedTrip, setSearchedTrip] = useState<SearchedTrip | null>(
    initialPlan.kind !== "invalid" ? { from: initialFrom, to: initialTo, date: initialDate, seats: initialSeats } : null
  );
  const plan = planTrip(from, to, universities);
  const searchReady = plan.kind !== "invalid";
  const today = new Date().toISOString().split("T")[0];

  const updateFrom = (value: string) => {
    setFrom(value);
    setSearchedTrip(null);
  };

  const updateTo = (value: string) => {
    setTo(value);
    setSearchedTrip(null);
  };

  const swap = () => {
    setFrom(to);
    setTo(from);
    setSearchedTrip(null);
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!searchReady) return;

    setSearchedTrip({ from, to, date: travelDate, seats });

    const params = new URLSearchParams({ from, to, seats: String(seats) });
    if (travelDate) params.set("date", travelDate);
    router.replace(`/trips?${params.toString()}`, { scroll: false });
  };

  const bookingParams = searchedTrip
    ? new URLSearchParams({
        from: searchedTrip.from,
        to: searchedTrip.to,
        ...(searchedTrip.date ? { date: searchedTrip.date } : {}),
        seats: String(searchedTrip.seats),
      }).toString()
    : "";

  return (
    <main className="min-h-screen bg-[#f4f8fd] text-[#101815]">

      <section className="bg-navy-midnight px-4 py-14 text-white sm:px-8 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-black uppercase tracking-[0.24em] text-sky-300">Trips</p>
          <h1 className="mt-3 max-w-3xl text-[clamp(2.4rem,6vw,4.5rem)] font-black leading-[1.04] tracking-[-0.035em]">
            Find your trip
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-blue-100 sm:text-lg">
            Choose where you&apos;re leaving from and where you&apos;re going — any town in Malawi, or a university campus.
          </p>
        </div>
      </section>

      <section className="px-4 py-10 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <form onSubmit={handleSearch} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xl sm:p-7">

            <div className="grid gap-5 lg:grid-cols-[1fr_1.35fr_0.8fr_0.65fr_auto] lg:items-end">
              <label className="block text-sm font-bold text-slate-700">
                <span className="mb-2 block">From</span>
                <PlaceSelect required value={from} onChange={updateFrom} universities={universities} placeholder="Leaving from" />
              </label>

              <label className="block text-sm font-bold text-slate-700">
                <span className="mb-2 flex items-center justify-between">
                  To
                  <button type="button" onClick={swap} className="text-xs font-black text-navy">
                    ⇄ Swap
                  </button>
                </span>
                <PlaceSelect required value={to} onChange={updateTo} universities={universities} placeholder="Going to" exclude={from} />
              </label>

              <label className="block text-sm font-bold text-slate-700">
                <span className="mb-2 block">Travel date</span>
                <input className="template-input" type="date" min={today} value={travelDate} onChange={(event) => setTravelDate(event.target.value)} />
              </label>

              <label className="block text-sm font-bold text-slate-700">
                <span className="mb-2 block">Passengers</span>
                <select className="template-input" value={seats} onChange={(event) => setSeats(Number(event.target.value))}>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((count) => (
                    <option key={count} value={count}>{count}</option>
                  ))}
                </select>
              </label>

              <button
                type="submit"
                disabled={!searchReady}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-navy px-6 text-sm font-black text-white transition hover:bg-navy-midnight disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <IconSearch className="h-4 w-4" />
                Search Trips
              </button>
            </div>
            {!searchReady && (
              <p className={`mt-4 text-sm ${from && to ? "font-semibold text-red-600" : "text-slate-500"}`} aria-live="polite">
                {from && to && plan.kind === "invalid" ? plan.reason : "Choose where you're leaving from and where you're going."}
              </p>
            )}
          </form>

          {searchedTrip && (
            <article className="mt-8 overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-sm">
              <div className="grid gap-6 p-6 md:grid-cols-[auto_1fr_auto] md:items-center md:p-8">
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-navy">
                  <IconRoute className="h-7 w-7" title="Your trip" />
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-navy">Your trip</p>
                  <h2 className="mt-1 text-xl font-black text-slate-900">
                    {searchedTrip.from} to {searchedTrip.to}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {searchedTrip.date ? `Travel date: ${searchedTrip.date}. ` : ""}
                    {searchedTrip.seats} passenger{searchedTrip.seats === 1 ? "" : "s"}. Continue to see the fare, pickup points and any scheduled buses for your date.
                  </p>
                </div>
                <Link
                  href={`/book?${bookingParams}`}
                  className="rounded-full bg-navy px-6 py-3 text-center text-sm font-black text-white transition hover:bg-navy-midnight"
                >
                  Book this trip
                </Link>
              </div>
            </article>
          )}
        </div>
      </section>

    </main>
  );
}
