"use client";

import { useMemo, useState } from "react";
import { formatMwk } from "@/lib/currency";
import type { CarHireListing } from "@/lib/serviceListings";
import { IconCar, IconUsers } from "../components/Icon";
import CarHireBookingModal from "../components/home/CarHireBookingModal";
import BookingSuccessModal, { type BookingSuccessData } from "../components/home/BookingSuccessModal";

type DriverFilter = "all" | "driver" | "self";

const FILTER_LABELS: Record<DriverFilter, string> = { all: "All cars", driver: "With driver", self: "Self-drive" };

// The car list on /car-hire. Booking uses the same pop-up as the home page.
export default function CarHireClient({ listings }: { listings: CarHireListing[] }) {
  const [filter, setFilter] = useState<DriverFilter>("all");
  const [selected, setSelected] = useState<CarHireListing | null>(null);
  const [success, setSuccess] = useState<BookingSuccessData | null>(null);

  const hasBoth = listings.some((listing) => listing.driverIncluded) && listings.some((listing) => !listing.driverIncluded);
  const shown = useMemo(
    () =>
      listings
        .filter((listing) => filter === "all" || (filter === "driver" ? listing.driverIncluded : !listing.driverIncluded))
        .sort((a, b) => a.dailyRate - b.dailyRate),
    [listings, filter]
  );

  return (
    <>
      {hasBoth && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter cars">
          {(Object.keys(FILTER_LABELS) as DriverFilter[]).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => setFilter(option)}
              className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                filter === option ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-700 hover:border-navy"
              }`}
            >
              {FILTER_LABELS[option]}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((listing) => (
          <article key={listing.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-50 text-navy">
                <IconCar className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <h3 className="font-bold leading-snug text-slate-900">{listing.vehicleLabel}</h3>
                <p className="text-sm text-slate-text">{listing.operatorDisplayName}</p>
              </div>
            </div>
            <ul className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
              <li className={`rounded-full px-3 py-1 ${listing.driverIncluded ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-700"}`}>
                {listing.driverIncluded ? "Driver included" : "Self-drive"}
              </li>
              {listing.capacity ? (
                <li className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                  <IconUsers className="h-3.5 w-3.5" />
                  {listing.capacity} seats
                </li>
              ) : null}
            </ul>
            <div className="mt-auto flex items-end justify-between gap-3 pt-5">
              <div>
                <p className="text-lg font-black text-slate-900">{formatMwk(listing.dailyRate)}</p>
                <p className="text-xs text-slate-text">per day</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(listing)}
                className="inline-flex min-h-11 items-center rounded-lg bg-orange px-5 text-sm font-bold text-navy transition hover:bg-orange-bright"
              >
                Book
              </button>
            </div>
          </article>
        ))}
      </div>

      {selected && (
        <CarHireBookingModal
          listing={selected}
          onClose={() => setSelected(null)}
          onSuccess={(data) => {
            setSelected(null);
            setSuccess(data);
          }}
        />
      )}
      {success && <BookingSuccessModal successData={success} onClose={() => setSuccess(null)} />}
    </>
  );
}
