"use client";

import { useState } from "react";
import { formatMwk } from "@/lib/currency";
import type { TaxiFareListing } from "@/lib/serviceListings";
import TaxiBookingModal from "../components/home/TaxiBookingModal";
import BookingSuccessModal, { type BookingSuccessData } from "../components/home/BookingSuccessModal";

// City taxi fares on /airport-taxi. Booking uses the same pop-up as the home page.
export default function TaxiFaresClient({ fares }: { fares: TaxiFareListing[] }) {
  const [selected, setSelected] = useState<TaxiFareListing | null>(null);
  const [success, setSuccess] = useState<BookingSuccessData | null>(null);

  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fares.map((fare) => (
          <li key={fare.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-bold leading-snug text-slate-900">
              {fare.originLabel} <span className="text-orange">→</span> {fare.destinationLabel}
            </h3>
            <p className="mt-1 text-sm text-slate-text">
              {[fare.operatorDisplayName, fare.maxPassengers ? `up to ${fare.maxPassengers} people` : ""].filter(Boolean).join(" · ")}
            </p>
            <div className="mt-auto flex items-end justify-between gap-3 pt-4">
              <div>
                <p className="text-lg font-black text-slate-900">{formatMwk(fare.fare)}</p>
                <p className="text-xs text-slate-text">fixed fare</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(fare)}
                className="inline-flex min-h-11 items-center rounded-lg bg-orange px-5 text-sm font-bold text-navy transition hover:bg-orange-bright"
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
