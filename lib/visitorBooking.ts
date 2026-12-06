// Rules for a visitor booking a partner transfer (airport pickup, drop-off
// or tourist trip). Pure — no Supabase or React — so it's unit-tested.

export const MIN_HOURS_BEFORE_PICKUP = 12;
export const PARTNER_RESPONSE_HOURS = 6;
// Unpaid visitor bookings are released after this long.
export const UNPAID_HOLD_MINUTES = 60;

const MALAWI_OFFSET = "+02:00";

export type TransferForBooking = {
  tripKind: string;
  maxPassengers: number | null;
  maxBags: number | null;
  fare: number;
};

export type VisitorBookingInput = {
  name: string;
  email: string;
  phone: string;
  country: string;
  pickupDate: string;
  pickupTime: string;
  passengers: number;
  bags: number | null;
  flightNumber: string | null;
  pickupDetails: string | null;
  notes: string | null;
};

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "");

// International numbers welcome: "+44 7700 900123", "+265 999 123 456".
// A Malawian number without a country code is accepted and given +265.
export function normalizeInternationalPhone(raw: unknown): string | null {
  const value = text(raw, 30);
  if (!value) return null;
  const digits = value.replace(/[^\d]/g, "");
  if (value.startsWith("+") || value.startsWith("00")) {
    const international = value.startsWith("00") ? digits.slice(2) : digits;
    return international.length >= 8 && international.length <= 15 ? `+${international}` : null;
  }
  if (/^0[1-9]\d{8}$/.test(digits)) return `+265${digits.slice(1)}`;
  return null;
}

// The pickup moment in Malawi time, as an ISO string with offset.
export function pickupAtIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  if (hours > 23 || minutes > 59) return null;
  // Reject impossible dates like 2026-02-30 (Date would roll them over).
  const [y, m, d] = date.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return `${date}T${time}:00${MALAWI_OFFSET}`;
}

export function validateVisitorBooking(
  input: Record<string, unknown>,
  transfer: TransferForBooking,
  now: Date = new Date()
): { ok: true; value: VisitorBookingInput & { pickupAt: string } } | { ok: false; error: string } {
  const name = text(input.name, 80);
  if (name.length < 2) return { ok: false, error: "Enter the lead traveller's full name" };

  const email = text(input.email, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: "Enter a valid email — your confirmation and driver details go there" };

  const phone = normalizeInternationalPhone(input.phone);
  if (!phone) return { ok: false, error: "Enter a phone number with its country code, e.g. +44 7700 900123" };

  const country = text(input.country, 60);
  if (!country) return { ok: false, error: "Which country are you travelling from?" };

  const pickupDate = text(input.pickupDate, 10);
  const pickupTime = text(input.pickupTime, 5);
  const pickupAt = pickupAtIso(pickupDate, pickupTime);
  if (!pickupAt) return { ok: false, error: "Choose the pickup date and time" };
  const hoursAhead = (new Date(pickupAt).getTime() - now.getTime()) / 3_600_000;
  if (hoursAhead < MIN_HOURS_BEFORE_PICKUP) {
    return { ok: false, error: `Please book at least ${MIN_HOURS_BEFORE_PICKUP} hours before pickup, so the driver can be confirmed` };
  }
  if (hoursAhead > 24 * 365) return { ok: false, error: "Pickup must be within the next 12 months" };

  const passengers = Number(input.passengers);
  if (!Number.isInteger(passengers) || passengers < 1) return { ok: false, error: "How many people are travelling?" };
  if (transfer.maxPassengers && passengers > transfer.maxPassengers) {
    return { ok: false, error: `This vehicle takes up to ${transfer.maxPassengers} passengers` };
  }

  let bags: number | null = null;
  if (input.bags !== undefined && input.bags !== null && input.bags !== "") {
    bags = Number(input.bags);
    if (!Number.isInteger(bags) || bags < 0 || bags > 200) return { ok: false, error: "Enter the number of bags" };
    if (transfer.maxBags !== null && transfer.maxBags !== undefined && bags > transfer.maxBags) {
      return { ok: false, error: `This vehicle takes up to ${transfer.maxBags} bags` };
    }
  }

  const flightNumber = text(input.flightNumber, 12).toUpperCase().replace(/\s+/g, "") || null;
  if (transfer.tripKind === "airport_pickup" && !flightNumber) {
    return { ok: false, error: "Enter your flight number so the driver can track a late arrival" };
  }
  if (flightNumber && !/^[A-Z0-9]{2,3}\d{1,5}[A-Z]?$/.test(flightNumber)) return { ok: false, error: "Check the flight number, e.g. ET877" };

  return {
    ok: true,
    value: {
      name,
      email,
      phone,
      country,
      pickupDate,
      pickupTime,
      pickupAt,
      passengers,
      bags,
      flightNumber,
      pickupDetails: text(input.pickupDetails, 160) || null,
      notes: text(input.notes, 300) || null,
    },
  };
}

// The partner must accept within PARTNER_RESPONSE_HOURS of payment, and in
// any case 3 hours before pickup.
export function partnerRespondBy(paidAt: string | Date, pickupAt: string | Date): Date {
  const fromPayment = new Date(paidAt).getTime() + PARTNER_RESPONSE_HOURS * 3_600_000;
  const beforePickup = new Date(pickupAt).getTime() - 3 * 3_600_000;
  return new Date(Math.min(fromPayment, beforePickup));
}

// "≈ US$34" next to a kwacha price; nothing if no rate is set.
export function approxUsd(mwk: number, usdRate: number | null | undefined): string | null {
  const rate = Number(usdRate);
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(mwk) || mwk <= 0) return null;
  const usd = mwk / rate;
  return `≈ US$${usd >= 100 ? Math.round(usd).toLocaleString("en-US") : usd.toFixed(0)}`;
}
