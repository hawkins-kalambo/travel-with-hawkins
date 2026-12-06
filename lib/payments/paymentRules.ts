// Money rules for starting a PayChangu payment: how much is charged and
// whether a payment may start. Pure (no Supabase, no network) so it is
// unit-tested directly — see paymentRules.test.ts.

import type { BookingRecord } from "@/lib/bookingUtils";
import type { PayChanguPaymentPurpose } from "./reference";

export function getExpectedAmount(booking: BookingRecord, paymentType: PayChanguPaymentPurpose): number | undefined {
  if (paymentType === "booking_fee") {
    return booking.bookingFeeAmount;
  }

  // Visitor transfers are priced per vehicle and paid in full up front:
  // the stored fare IS the total, however many passengers travel.
  if (booking.paymentMode === "full_upfront") {
    return typeof booking.fare === "number" && Number.isFinite(booking.fare) && booking.fare > 0 ? booking.fare : undefined;
  }

  // Transport fare was previously charged once regardless of seat count —
  // booking 10 seats and paying for one settled the fare for all of them.
  // Matches the seats * ticketPrice math the admin dashboard's own revenue
  // reporting already uses (app/admin/page.tsx).
  if (typeof booking.fare !== "number" || !Number.isFinite(booking.fare)) {
    return undefined;
  }

  const seats = typeof booking.seats === "number" && Number.isFinite(booking.seats) && booking.seats > 0 ? booking.seats : 1;
  return booking.fare * seats;
}

// Why this payment can't start, or null if it can.
export function paymentIneligibility(booking: BookingRecord, paymentType: PayChanguPaymentPurpose, now: Date = new Date()): string | null {
  if (booking.status === "Cancelled") {
    return "booking_cancelled";
  }

  if (paymentType === "booking_fee") {
    if (booking.bookingFeeStatus === "paid") {
      return "booking_fee_already_paid";
    }
    if (booking.bookingExpiresAt && new Date(booking.bookingExpiresAt).getTime() < now.getTime()) {
      return "booking_expired";
    }
  } else if (booking.paymentMode === "full_upfront") {
    // Visitor transfer: no booking fee — the whole price is the one payment,
    // and it must be made while the booking is still held.
    if (booking.fareStatus === "paid" || booking.fareStatus === "cash_collected") {
      return "fare_already_paid";
    }
    if (booking.status === "Expired" || (booking.bookingExpiresAt && new Date(booking.bookingExpiresAt).getTime() < now.getTime())) {
      return "booking_expired";
    }
  } else {
    // Transport fare can only be paid online once the booking fee is
    // settled — the fee is what confirms the seat; the fare is a separate,
    // later step (see db/migrations/2026_08_01_payments_wallet_audit_foundation.sql).
    if (booking.bookingFeeStatus !== "paid") {
      return "booking_fee_not_paid";
    }
    // Also blocks re-paying online after cash was collected and confirmed
    // by an admin (selectCashFarePayment in payment-service.ts already checks both states
    // — this path previously only checked "paid", so a fare already
    // cash-collected could be paid again online, silently overwriting
    // fare_payment_method and erasing the cash-collection record).
    if (booking.fareStatus === "paid" || booking.fareStatus === "cash_collected") {
      return "fare_already_paid";
    }
  }

  return null;
}
