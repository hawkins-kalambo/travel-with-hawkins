"use client";

import { FormEvent, useState } from "react";
import { formatMwk } from "@/lib/currency";
import { MIN_HOURS_BEFORE_PICKUP } from "@/lib/visitorBooking";

type Props = {
  transferId: string;
  tripKind: string;
  maxPassengers: number | null;
  maxBags: number | null;
  price: number;
};

function earliestDate(): string {
  const soonest = new Date(Date.now() + MIN_HOURS_BEFORE_PICKUP * 3_600_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Blantyre", year: "numeric", month: "2-digit", day: "2-digit" }).format(soonest);
}

export default function VisitorBookingForm({ transferId, tripKind, maxPassengers, maxBags, price }: Props) {
  const isAirportPickup = tripKind === "airport_pickup";
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    country: "",
    pickupDate: "",
    pickupTime: "",
    passengers: "1",
    bags: "",
    flightNumber: "",
    pickupDetails: "",
    notes: "",
  });
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/visitor-transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transferId, ...form, passengers: Number(form.passengers), bags: form.bags === "" ? undefined : Number(form.bags) }),
      });
      const result = (await response.json()) as { success?: boolean; checkoutUrl?: string; error?: string; bookingId?: string };
      if (result.success && result.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return;
      }
      setError(result.bookingId ? `${result.error} (Booking ${result.bookingId})` : result.error || "Something went wrong. Please try again.");
    } catch {
      setError("We couldn't reach our server. Check your connection and try again.");
    }
    setSubmitting(false);
  };

  const field = "mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";
  const label = "block text-sm font-semibold text-slate-700";

  return (
    <form onSubmit={submit} className="mt-6 space-y-5">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-base font-bold text-slate-900">Your trip</legend>
        <label className={label}>
          Pickup date *
          <input type="date" required min={earliestDate()} value={form.pickupDate} onChange={(e) => set("pickupDate", e.target.value)} className={field} />
        </label>
        <label className={label}>
          {isAirportPickup ? "Flight landing time (Malawi time) *" : "Pickup time (Malawi time) *"}
          <input type="time" required value={form.pickupTime} onChange={(e) => set("pickupTime", e.target.value)} className={field} />
        </label>
        {(isAirportPickup || tripKind === "airport_dropoff") && (
          <label className={label}>
            Flight number {isAirportPickup ? "*" : "(optional)"}
            <input
              required={isAirportPickup}
              value={form.flightNumber}
              onChange={(e) => set("flightNumber", e.target.value)}
              placeholder="e.g. ET877"
              maxLength={12}
              className={field}
            />
          </label>
        )}
        <label className={label}>
          {isAirportPickup ? "Hotel or address to drop you at" : "Exact pickup address or hotel"}
          <input
            value={form.pickupDetails}
            onChange={(e) => set("pickupDetails", e.target.value)}
            placeholder="e.g. Sunbird Capital Hotel, Area 3"
            maxLength={160}
            className={field}
          />
        </label>
        <label className={label}>
          Passengers *
          <input
            type="number"
            required
            min={1}
            max={maxPassengers ?? 80}
            value={form.passengers}
            onChange={(e) => set("passengers", e.target.value)}
            className={field}
          />
        </label>
        <label className={label}>
          Bags
          <input type="number" min={0} max={maxBags ?? 200} value={form.bags} onChange={(e) => set("bags", e.target.value)} className={field} />
        </label>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-base font-bold text-slate-900">Lead traveller</legend>
        <label className={label}>
          Full name *
          <input required value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" maxLength={80} className={field} />
        </label>
        <label className={label}>
          Email *
          <input type="email" required value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" className={field} />
        </label>
        <label className={label}>
          Phone / WhatsApp (with country code) *
          <input
            type="tel"
            required
            value={form.phone}
            onChange={(e) => set("phone", e.target.value)}
            placeholder="+44 7700 900123"
            autoComplete="tel"
            className={field}
          />
        </label>
        <label className={label}>
          Country you&apos;re travelling from *
          <input required value={form.country} onChange={(e) => set("country", e.target.value)} autoComplete="country-name" maxLength={60} className={field} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Anything the driver should know?
          <textarea
            rows={2}
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
            maxLength={300}
            placeholder="e.g. travelling with a child seat, extra luggage"
            className={field}
          />
        </label>
      </fieldset>

      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1" />
        <span>
          I understand the price of {formatMwk(price)} is for the whole vehicle and is charged in Malawi kwacha. If the partner can&apos;t do my trip,
          Travel With Hawkins arranges another or refunds me in full.{" "}
          <a href="/terms" className="font-semibold text-[#0f3f78] underline" target="_blank">
            Terms
          </a>
        </span>
      </label>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <button type="submit" disabled={submitting || !agreed} className="w-full rounded-xl bg-[#0f3f78] px-5 py-3 text-base font-bold text-white disabled:opacity-50">
        {submitting ? "Opening secure payment…" : `Continue to payment — ${formatMwk(price)}`}
      </button>
      <p className="text-center text-xs text-slate-500">Secure payment by card or mobile money through PayChangu.</p>
    </form>
  );
}
