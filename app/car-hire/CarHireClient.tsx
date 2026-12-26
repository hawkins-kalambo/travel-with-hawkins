"use client";

import { useMemo, useState } from "react";
import { formatMwk } from "@/lib/currency";
import type { CarHireListing } from "@/lib/serviceListings";
import { listingButton, listingCard, listingPrice, listingTitle } from "../components/services/listing";
import { IconCar, IconUsers } from "../components/Icon";
import CarHireBookingModal from "../components/home/CarHireBookingModal";
import BookingSuccessModal, { type BookingSuccessData } from "../components/home/BookingSuccessModal";

type DriverFilter = "all" | "driver" | "self";

const FILTER_LABELS: Record<DriverFilter, string> = { all: "All cars", driver: "With a driver", self: "I drive" };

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
              className={`min-h-11 rounded-xl border-[1.5px] px-4 text-[15px] font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${filter === option ? "border-navy bg-navy text-white" : "border-[#b9c5d8] bg-white text-navy hover:border-navy"}`}
            >
              {FILTER_LABELS[option]}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((listing) => (
          <article key={listing.id} className={listingCard}>
            <div className="flex items-start gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#e4ecf7] text-navy">
                <IconCar className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <h3 className={listingTitle}>{listing.vehicleLabel}</h3>
                <p className="text-[15px] text-slate-text">{listing.operatorDisplayName}</p>
              </div>
            </div>
            <ul className="mt-4 flex flex-wrap gap-2 text-[13px] font-bold">
              <li className={`rounded-full px-3 py-1 ${listing.driverIncluded ? "bg-[#e6f4ec] text-[#0f6b38]" : "bg-[#e4ecf7] text-navy"}`}>
                {listing.driverIncluded ? "With a driver" : "You drive"}
              </li>
              {listing.capacity ? (
                <li className="inline-flex items-center gap-1 rounded-full bg-[#e4ecf7] px-3 py-1 text-navy">
                  <IconUsers className="h-3.5 w-3.5" />
                  {listing.capacity} seats
                </li>
              ) : null}
            </ul>
            <div className="mt-auto flex items-end justify-between gap-3 pt-5">
              <div>
                <p className={listingPrice}>{formatMwk(listing.dailyRate)}</p>
                <p className="text-sm text-slate-text">for one day</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(listing)}
                className={listingButton}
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
