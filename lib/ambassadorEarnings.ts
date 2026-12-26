// What an ambassador has earned, with no database. Tested in
// ambassadorEarnings.test.ts.
//
// A commission moves with its booking: someone books, they pay, our team
// checks and approves it, then we pay it out. Money for a booking that was
// cancelled, never paid or no longer exists is not earned, so it is never
// part of a total.

export type Stage = "unpaid" | "checking" | "ready" | "paid" | "lost";

export type Referral = {
  id: string;
  booking_id?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  route?: string | null;
  travel_date?: string | null;
  commission_amount?: number | string | null;
  commission_status?: string | null;
  created_at?: string | null;
  approved_at?: string | null;
  paid_at?: string | null;
  /** Null when the booking is no longer in the system; missing when it could not be looked up. */
  booking_payment_status?: { bookingStatus?: string | null; bookingFeeStatus?: string | null; fareStatus?: string | null } | null;
};

const low = (value: unknown) => String(value ?? "").trim().toLowerCase();
export const amountOf = (row: Referral) => Math.max(0, Number(row.commission_amount) || 0);

/** `today` is the date in Malawi, YYYY-MM-DD. */
export function stageOf(row: Referral, today: string): Stage {
  const commission = low(row.commission_status);
  if (commission === "paid") return "paid";
  if (commission === "cancelled") return "lost";
  if (commission === "approved") return "ready";

  const booking = row.booking_payment_status;
  if (booking === undefined) return "checking";
  if (booking === null) return "lost";
  if (["cancelled", "expired"].includes(low(booking.bookingStatus))) return "lost";
  if (low(booking.bookingFeeStatus) === "paid" || ["paid", "cash_collected"].includes(low(booking.fareStatus))) return "checking";
  const day = String(row.travel_date ?? "").slice(0, 10);
  const over = /^\d{4}-\d{2}-\d{2}$/.test(day) && day < today;
  return over || low(booking.bookingStatus) === "completed" ? "lost" : "unpaid";
}

/** Why a booking earns nothing, in a few words. */
export function lostReason(row: Referral): string {
  const status = low(row.booking_payment_status?.bookingStatus);
  if (low(row.commission_status) === "cancelled" || status === "cancelled") return "Booking cancelled";
  return row.booking_payment_status ? "Not paid in time" : "Booking removed";
}

export type Totals = Record<Stage, { people: number; money: number }>;

export function totalsOf(rows: Referral[], today: string): Totals {
  const totals: Totals = { unpaid: { people: 0, money: 0 }, checking: { people: 0, money: 0 }, ready: { people: 0, money: 0 }, paid: { people: 0, money: 0 }, lost: { people: 0, money: 0 } };
  for (const row of rows) {
    const stage = totals[stageOf(row, today)];
    stage.people += 1;
    stage.money += amountOf(row);
  }
  return totals;
}

export type EarningTrip = { from: string; to: string; bothWays: boolean; type: "fixed" | "percentage"; amount: number };

/** One line for each road, with both directions together when they pay the same. */
export function earningTrips(routes: { from: string; to: string; type: "fixed" | "percentage"; amount: number }[]): EarningTrip[] {
  const lines: EarningTrip[] = [];
  for (const route of routes) {
    if (route.amount <= 0) continue;
    const same = (line: EarningTrip) => line.type === route.type && line.amount === route.amount;
    if (lines.some((line) => same(line) && line.from === route.from && line.to === route.to)) continue;
    const back = lines.find((line) => same(line) && line.from === route.to && line.to === route.from);
    if (back) back.bothWays = true;
    else lines.push({ ...route, bothWays: false });
  }
  return lines.sort((a, b) => (a.type === b.type ? b.amount - a.amount : a.type === "fixed" ? -1 : 1) || a.from.localeCompare(b.from));
}

export function shareLink(origin: string, code: string, trip?: { from: string; to: string }): string {
  const params = new URLSearchParams({ ref: code, ...(trip ? { from: trip.from, to: trip.to } : {}) });
  return `${origin.replace(/\/+$/, "")}/book?${params.toString()}`;
}

/** "Mzuzu University (MZUNI)" as students say it in a list: "MZUNI". */
export const shortPlace = (place: string) => place.match(/\(([A-Z]{2,8})\)\s*$/)?.[1] ?? place;
/** The same place in a message: "Mzuzu University". */
export const plainPlace = (place: string) => place.replace(/\s*\([A-Z]{2,8}\)\s*$/, "");
/** "Blantyre → Mzuzu University (MZUNI)" as "Blantyre to MZUNI". */
export const roadOf = (route: string | null | undefined, place = shortPlace) => String(route || "a trip").split(/ → | - /).map((end) => place(end.trim())).join(" to ");

export const firstNameOf = (name: string | null | undefined) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

/** The wa.me number for a phone written in any of our formats. */
export function whatsAppNumber(phone: string | null | undefined): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^0(?=\d{9}$)/, "265");
  return digits.length >= 10 ? digits : null;
}
export const whatsAppLink = (text: string, phone?: string | null) => `https://wa.me/${(phone && whatsAppNumber(phone)) || ""}?text=${encodeURIComponent(text)}`;
