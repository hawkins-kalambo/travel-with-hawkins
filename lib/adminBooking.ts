// What a booking needs from the team, in plain words. No database.
// Tested in adminBooking.test.ts.

import type { BookingRecord } from "./bookingTypes.ts";
import { formatMwk } from "./currency.ts";

export type StateTone = "good" | "wait" | "plain" | "bad";
export type BookingState = { tone: StateTone; text: string };
type Booking = Pick<BookingRecord, "status" | "bookingFeeStatus" | "bookingExpiresAt" | "fareStatus" | "paymentMode" | "partnerStatus" | "travelDate" | "fare" | "seats" | "bookingFeeAmount">;

export const isGone = (booking: Pick<Booking, "status">) => booking.status === "Cancelled" || booking.status === "Expired";
export const fareIsPaid = (booking: Pick<Booking, "fareStatus">) => booking.fareStatus === "paid" || booking.fareStatus === "cash_collected";
export const seatIsPaid = (booking: Booking) => booking.bookingFeeStatus === "paid" || fareIsPaid(booking);
/** The time to pay is over, even if the clean-up has not marked it yet. */
export const holdEnded = (booking: Booking, now = Date.now()) => !seatIsPaid(booking) && Boolean(booking.bookingExpiresAt) && Date.parse(booking.bookingExpiresAt!) < now;
export const fareTotal = (booking: Pick<Booking, "fare" | "seats">) => (booking.fare && booking.fare > 0 ? booking.fare * (booking.seats || 1) : 0);

/** One short answer to "how is this booking?", for lists. */
export function bookingState(booking: Booking, today: string, now = Date.now()): BookingState {
  if (booking.status === "Cancelled") return { tone: "bad", text: "Cancelled" };
  if (booking.status === "Expired" || holdEnded(booking, now)) return { tone: "plain", text: "Not paid in time" };
  if (booking.paymentMode === "full_upfront") {
    if (!fareIsPaid(booking)) return { tone: "wait", text: "Not paid yet" };
    if (booking.partnerStatus === "declined") return { tone: "bad", text: "Company said no" };
    if (booking.partnerStatus === "timed_out") return { tone: "bad", text: "Company did not answer" };
    if (booking.partnerStatus !== "accepted") return { tone: "wait", text: "Company must answer" };
  }
  if (booking.status === "Completed") return { tone: "plain", text: "Finished" };
  if (booking.status === "Arrived") return { tone: "good", text: "Arrived" };
  if (booking.status === "Departed") return { tone: "good", text: "On the road" };
  if (booking.status === "Boarding") return { tone: "good", text: "Boarding" };
  if (!seatIsPaid(booking)) return { tone: "wait", text: "Not paid yet" };
  if (booking.travelDate && booking.travelDate.slice(0, 10) < today) return { tone: "plain", text: "Trip is over" };
  if (fareIsPaid(booking)) return { tone: "good", text: "All paid" };
  return { tone: "good", text: "Seat paid" };
}

/** Still to come and not paid: the people worth a call. */
export const needsPayment = (booking: Booking, today: string, now = Date.now()) => !isGone(booking) && !seatIsPaid(booking) && !holdEnded(booking, now) && (booking.travelDate ?? "").slice(0, 10) >= today;
/** Paid airport and tour bookings no company has taken. */
export const needsCompany = (booking: Booking) => !isGone(booking) && booking.paymentMode === "full_upfront" && booking.fareStatus === "paid" && (booking.partnerStatus === "declined" || booking.partnerStatus === "timed_out");

const clock = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Blantyre", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/,/g, "");

/** What happens next with this booking, in a sentence or two. */
export function bookingNext(booking: Booking, today: string, now = Date.now()): { title: string; note: string } {
  const paid = seatIsPaid(booking);
  const due = fareIsPaid(booking) ? 0 : fareTotal(booking);
  const collect = due ? `${formatMwk(due)} for the fare is still to pay${booking.fareStatus === "cash_selected" ? ", in cash at the bus" : ""}.` : "";
  if (booking.status === "Cancelled") return { title: "This booking is cancelled", note: paid ? "They had paid. Check that the money went back." : "Nothing was paid." };
  if (booking.status === "Expired" || holdEnded(booking, now)) return { title: "They did not pay in time", note: "The seat is free for someone else. If they still want to travel, they can book again." };
  if (booking.paymentMode === "full_upfront") {
    if (!fareIsPaid(booking)) return { title: "Waiting for payment", note: "The company is asked when the traveller has paid." };
    if (booking.partnerStatus === "declined") return { title: "The company said no", note: "The traveller has paid. Find another company, or give the money back." };
    if (booking.partnerStatus === "timed_out") return { title: "The company did not answer", note: "The traveller has paid. Call the company, find another one, or give the money back." };
    if (booking.partnerStatus !== "accepted") return { title: "Waiting for the company", note: "The traveller has paid. The company must say yes or no." };
  }
  if (booking.status === "Completed") return { title: "This trip is finished", note: "Nothing to do." };
  if (booking.status === "Arrived") return { title: "They have arrived", note: collect || "Nothing to do." };
  if (booking.status === "Departed") return { title: "They are on the road", note: collect || "Everything is paid." };
  if (booking.status === "Boarding") return { title: "The bus is boarding", note: collect || "Everything is paid." };
  if (!paid) return { title: "Waiting for payment", note: booking.bookingExpiresAt ? `We hold the seat until ${clock(booking.bookingExpiresAt)}.` : "The seat is held until they pay or you cancel." };
  if ((booking.travelDate ?? "").slice(0, 10) < today) return { title: "The travel day has passed", note: `It was never marked as finished.${collect ? ` ${collect}` : ""}` };
  return { title: "Ready to travel", note: collect || "Everything is paid." };
}

const ACTIONS: Record<string, string> = {
  cancel_booking: "Cancelled by our team",
  operator_cancel_booking: "Cancelled by the bus company",
  reschedule_booking: "Moved to another day",
  move_booking: "Moved to another bus",
  record_manual_fare_payment: "Fare payment written down",
  collect_cash_fare: "Cash fare collected",
  operator_update_journey_status: "Bus company changed where they are",
  update_booking: "Changed by our team",
};
const STATUS_WORDS: Record<string, string> = { Confirmed: "Marked as confirmed", Boarding: "Marked as boarding", Departed: "Marked as on the road", Arrived: "Marked as arrived", Completed: "Marked as finished" };

/** One line of the booking's history. */
export function historyLine(entry: { action: string; previous_value?: unknown; new_value?: unknown }): string {
  const before = (entry.previous_value ?? {}) as Record<string, unknown>;
  const after = (entry.new_value ?? {}) as Record<string, unknown>;
  if ((entry.action === "update_booking" || entry.action === "operator_update_journey_status") && typeof after.status === "string" && after.status !== before.status && STATUS_WORDS[after.status]) return STATUS_WORDS[after.status];
  if (entry.action === "update_booking" && Number(after.fare) !== Number(before.fare) && Number(after.fare) > 0) return `Fare set to ${formatMwk(Number(after.fare))}`;
  return ACTIONS[entry.action] ?? entry.action.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}
