import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { commissionSplit } from "@/lib/visitorPlaces";
import { malawiToday } from "@/lib/documentExpiry";

// What each operator has earned and is owed (overhaul plan, phase 6).
//
// Every fare paid online lands in Travel with Hawkins' PayChangu account, so
// the operator is owed their share of it. A fare paid in cash is already in
// the operator's hands, so they owe Travel with Hawkins any commission on it.
// Bus tickets carry no commission (Travel with Hawkins earns the booking
// fee); car hire and airport trips carry the operator's commission rate.
// Recorded payouts are subtracted. Worked out from bookings each time, so it
// always matches them.

export type EarningsBooking = {
  booking_id: string;
  operator_id: string | null;
  service_type: string | null;
  departure_id: string | null;
  fare: number | null;
  seats: number | null;
  payment_mode: string | null;
  fare_status: string | null;
  fare_paid_at: string | null;
  fare_cash_collected_at: string | null;
  platform_commission_amount: number | null;
  platform_commission_percent: number | null;
  status: string | null;
  travel_date: string | null;
};

export type Payout = { id: string; amount: number; method: string; reference: string; note: string | null; paid_at: string };

export type Entry = {
  bookingId: string;
  at: string;
  kind: "online" | "cash";
  total: number;
  commission: number;
  /** + the operator is owed this; − the operator owes it. */
  balance: number;
};

export type WeekStatement = {
  weekStart: string;
  weekEnd: string;
  tripsRun: number;
  seatsSold: number;
  faresOnline: number;
  faresCash: number;
  commission: number;
  earned: number;
  paidOut: number;
};

export type Earnings = {
  due: number;
  totals: { faresOnline: number; faresCash: number; commission: number; earned: number; paidOut: number };
  weeks: WeekStatement[];
  payouts: Payout[];
  lastPayout: Payout | null;
};

export const EARNINGS_BOOKING_COLUMNS =
  "booking_id, operator_id, service_type, departure_id, fare, seats, payment_mode, fare_status, fare_paid_at, fare_cash_collected_at, platform_commission_amount, platform_commission_percent, status, travel_date";

/** What the customer paid for the trip itself (not the booking fee). */
export function fareTotal(b: EarningsBooking): number {
  const fare = Number(b.fare);
  if (!Number.isFinite(fare) || fare <= 0) return 0;
  if (b.payment_mode === "full_upfront") return fare; // visitor transfers: priced per vehicle
  return fare * Math.max(1, Number(b.seats) || 1); // buses: fare is per seat
}

export function commissionOn(b: EarningsBooking, defaultPercent: number): number {
  if (!b.service_type || b.service_type === "intercity" || b.service_type === "student") return 0;
  const stored = Number(b.platform_commission_amount);
  if (Number.isFinite(stored) && stored >= 0 && b.platform_commission_amount !== null) return stored;
  return commissionSplit(fareTotal(b), Number(b.platform_commission_percent ?? defaultPercent)).commission;
}

/** The money movements one booking causes on the operator's account. */
export function entryFor(b: EarningsBooking, defaultPercent: number): Entry | null {
  const total = fareTotal(b);
  if (total <= 0) return null;
  const commission = commissionOn(b, defaultPercent);
  if (b.fare_status === "paid" && b.fare_paid_at) {
    return { bookingId: b.booking_id, at: b.fare_paid_at, kind: "online", total, commission, balance: total - commission };
  }
  if (b.fare_status === "cash_collected") {
    const at = b.fare_cash_collected_at ?? (b.travel_date ? `${b.travel_date}T12:00:00Z` : null);
    if (!at) return null;
    return { bookingId: b.booking_id, at, kind: "cash", total, commission, balance: commission === 0 ? 0 : -commission };
  }
  return null;
}

/** Monday of the Malawi week containing `isoDate` (YYYY-MM-DD). */
export function weekStartOf(isoDate: string): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  const shift = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - shift * 86_400_000).toISOString().slice(0, 10);
}

function malawiDate(iso: string): string {
  return new Date(Date.parse(iso) + 2 * 3_600_000).toISOString().slice(0, 10);
}

export function buildEarnings(input: {
  bookings: EarningsBooking[];
  payouts: Payout[];
  trips: { id: string; travel_date: string; status: string | null }[];
  defaultPercent: number;
  today: string;
  weeks?: number;
}): Earnings {
  const entries = input.bookings.map((b) => entryFor(b, input.defaultPercent)).filter((e): e is Entry => e !== null);
  const paidOut = input.payouts.reduce((a, p) => a + Number(p.amount), 0);
  const earned = entries.reduce((a, e) => a + e.balance, 0);

  const weeks: WeekStatement[] = [];
  const count = input.weeks ?? 8;
  const thisWeek = weekStartOf(input.today);
  for (let i = 0; i < count; i++) {
    const start = new Date(Date.parse(`${thisWeek}T12:00:00Z`) - i * 7 * 86_400_000).toISOString().slice(0, 10);
    const end = new Date(Date.parse(`${start}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
    const inWeek = (date: string) => date >= start && date <= end;
    const weekEntries = entries.filter((e) => inWeek(malawiDate(e.at)));
    const weekTrips = input.trips.filter((t) => inWeek(t.travel_date) && t.travel_date <= input.today && t.status !== "cancelled");
    const tripIds = new Set(weekTrips.map((t) => t.id));
    weeks.push({
      weekStart: start,
      weekEnd: end,
      tripsRun: weekTrips.length,
      seatsSold: input.bookings
        .filter((b) => b.departure_id && tripIds.has(b.departure_id) && b.status !== "Cancelled" && b.status !== "Expired")
        .reduce((a, b) => a + Math.max(1, Number(b.seats) || 1), 0),
      faresOnline: weekEntries.filter((e) => e.kind === "online").reduce((a, e) => a + e.total, 0),
      faresCash: weekEntries.filter((e) => e.kind === "cash").reduce((a, e) => a + e.total, 0),
      commission: weekEntries.reduce((a, e) => a + e.commission, 0),
      earned: weekEntries.reduce((a, e) => a + e.balance, 0),
      paidOut: input.payouts.filter((p) => inWeek(malawiDate(p.paid_at))).reduce((a, p) => a + Number(p.amount), 0),
    });
  }

  const payouts = [...input.payouts].sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  return {
    due: earned - paidOut,
    totals: {
      faresOnline: entries.filter((e) => e.kind === "online").reduce((a, e) => a + e.total, 0),
      faresCash: entries.filter((e) => e.kind === "cash").reduce((a, e) => a + e.total, 0),
      commission: entries.reduce((a, e) => a + e.commission, 0),
      earned,
      paidOut,
    },
    weeks,
    payouts,
    lastPayout: payouts[0] ?? null,
  };
}

/** Loads and works out one operator's earnings. */
export async function loadOperatorEarnings(operatorId: string, now = new Date()): Promise<Earnings | null> {
  const [operator, bookings, payouts, trips] = await Promise.all([
    supabaseAdmin.from("operators").select("commission_percent").eq("id", operatorId).maybeSingle(),
    supabaseAdmin.from("bookings").select(EARNINGS_BOOKING_COLUMNS).eq("operator_id", operatorId).limit(5000),
    supabaseAdmin.from("operator_payouts").select("id, amount, method, reference, note, paid_at").eq("operator_id", operatorId).order("paid_at", { ascending: false }).limit(500),
    supabaseAdmin.from("route_departures").select("id, travel_date, status, route:routes!inner(operator_id)").eq("route.operator_id", operatorId).limit(5000),
  ]);
  if (bookings.error || payouts.error) return null;
  return buildEarnings({
    bookings: (bookings.data ?? []) as EarningsBooking[],
    payouts: (payouts.data ?? []) as Payout[],
    trips: ((trips.data ?? []) as { id: string; travel_date: string; status: string | null }[]).map((t) => ({ id: t.id, travel_date: String(t.travel_date), status: t.status })),
    defaultPercent: Number(operator.data?.commission_percent ?? 10),
    today: malawiToday(now),
  });
}

/** Amount owed to every operator, for the admin's Payouts page. */
export async function loadAllBalances(): Promise<Map<string, { due: number; earned: number; paidOut: number; lastPayoutAt: string | null }>> {
  const [operators, bookings, payouts] = await Promise.all([
    supabaseAdmin.from("operators").select("id, commission_percent"),
    supabaseAdmin.from("bookings").select(EARNINGS_BOOKING_COLUMNS).not("operator_id", "is", null).in("fare_status", ["paid", "cash_collected"]).limit(20000),
    supabaseAdmin.from("operator_payouts").select("operator_id, amount, paid_at").limit(20000),
  ]);
  const percent = new Map(((operators.data ?? []) as { id: string; commission_percent: number | null }[]).map((o) => [o.id, Number(o.commission_percent ?? 10)]));
  const result = new Map<string, { due: number; earned: number; paidOut: number; lastPayoutAt: string | null }>();
  const row = (id: string) => {
    if (!result.has(id)) result.set(id, { due: 0, earned: 0, paidOut: 0, lastPayoutAt: null });
    return result.get(id)!;
  };
  for (const b of (bookings.data ?? []) as EarningsBooking[]) {
    const entry = entryFor(b, percent.get(String(b.operator_id)) ?? 10);
    if (entry) row(String(b.operator_id)).earned += entry.balance;
  }
  for (const p of (payouts.data ?? []) as { operator_id: string; amount: number; paid_at: string }[]) {
    const r = row(p.operator_id);
    r.paidOut += Number(p.amount);
    if (!r.lastPayoutAt || p.paid_at > r.lastPayoutAt) r.lastPayoutAt = p.paid_at;
  }
  for (const r of result.values()) r.due = r.earned - r.paidOut;
  return result;
}
