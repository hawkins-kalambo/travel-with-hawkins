"use client";

import { useState } from "react";
import { formatMwk } from "@/lib/currency";
import type { TaxiFareListing } from "@/lib/serviceListings";
import { listingButton, listingCard, listingPrice, listingTitle } from "../components/services/listing";
import TaxiBookingModal from "../components/home/TaxiBookingModal";
import BookingSuccessModal, { type BookingSuccessData } from "../components/home/BookingSuccessModal";

// City taxi fares on /airport-taxi. Booking uses the same pop-up as the home page.
export default function TaxiFaresClient({ fares }: { fares: TaxiFareListing[] }) {
  const [selected, setSelected] = useState<TaxiFareListing | null>(null);
  const [success, setSuccess] = useState<BookingSuccessData | null>(null);

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fares.map((fare) => (
          <li key={fare.id} className={listingCard}>
            <h3 className={listingTitle}>
              {fare.originLabel} to {fare.destinationLabel}
            </h3>
            <p className="mt-1 text-[15px] leading-snug text-slate-text">
              {[fare.operatorDisplayName, fare.maxPassengers ? `up to ${fare.maxPassengers} people` : ""].filter(Boolean).join(", ")}
            </p>
            <div className="mt-auto flex items-end justify-between gap-3 pt-4">
              <div>
                <p className={listingPrice}>{formatMwk(fare.fare)}</p>
                <p className="text-sm text-slate-text">fixed fare</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(fare)}
                className={listingButton}
              >
                Book
              </button>
            </div>
          </li>
        ))}
      </ul>

      {selected && (
        <TaxiBookingModal
          fare={selected}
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
