// All booking and payment figures together, for the admin portal. No database.
// Tested in bookingFigures.test.ts.
//
// Money still to come counts only people who can still pay: a booking that was
// cancelled, or not paid in time, is not money we are waiting for.

import { fareIsPaid, fareTotal, holdEnded, isGone } from "./adminBooking.ts";
import type { BookingRecord } from "./bookingTypes.ts";

type Pot = { bookings: number; money: number };
export type Figures = {
  bookings: number;
  seats: number;
  travellers: number;
  finished: number;
  cancelled: number;
  notPaidInTime: number;
  fees: { paid: Pot; waiting: Pot; look: Pot };
  fares: { paid: Pot; waiting: Pot; look: Pot };
  collected: number;
  toCollect: number;
};

const pot = (): Pot => ({ bookings: 0, money: 0 });
const add = (to: Pot, money: number) => { to.bookings += 1; to.money += money; };

export function bookingFigures(bookings: BookingRecord[], now = Date.now()): Figures {
  const figures: Figures = { bookings: bookings.length, seats: 0, travellers: 0, finished: 0, cancelled: 0, notPaidInTime: 0, fees: { paid: pot(), waiting: pot(), look: pot() }, fares: { paid: pot(), waiting: pot(), look: pot() }, collected: 0, toCollect: 0 };
  const people = new Set<string>();
  for (const booking of bookings) {
    const late = booking.status === "Expired" || (!isGone(booking) && holdEnded(booking, now));
    const over = isGone(booking) || late;
    if (booking.status === "Cancelled") figures.cancelled += 1;
    if (late) figures.notPaidInTime += 1;
    if (booking.status === "Completed" || booking.status === "Arrived") figures.finished += 1;
    if (!over) {
      figures.seats += booking.seats || 1;
      const who = (booking.phone ?? "").replace(/\D/g, "").slice(-9) || booking.studentId;
      if (who) people.add(who);
    }
    const fee = booking.bookingFeeAmount ?? 0;
    const feeStatus = booking.bookingFeeStatus ?? "unpaid";
    if (feeStatus === "paid") add(figures.fees.paid, fee);
    else if (feeStatus === "refunded" || feeStatus === "partially_refunded" || (feeStatus === "failed" && !over)) add(figures.fees.look, fee);
    else if (!over && booking.paymentMode !== "full_upfront") add(figures.fees.waiting, fee);
    const fare = fareTotal(booking);
    if (fareIsPaid(booking)) add(figures.fares.paid, fare);
    else if (booking.fareStatus === "refunded" || (booking.fareStatus === "failed" && !over)) add(figures.fares.look, fare);
    else if (!over) add(figures.fares.waiting, fare);
  }
  figures.travellers = people.size;
  figures.collected = figures.fees.paid.money + figures.fares.paid.money;
  figures.toCollect = figures.fees.waiting.money + figures.fares.waiting.money;
  return figures;
}
