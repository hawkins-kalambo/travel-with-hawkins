// D17: a booking is owed a refund when the operator cancels it after the
// customer has already paid something (booking fee or fare). No money is
// moved automatically — this only identifies what the Hawkins team must
// refund by hand. Pure, so it can be unit-tested without a database.
export function hasCustomerPayment(booking: { bookingFeeStatus?: string | null; fareStatus?: string | null }): boolean {
  const feePaid = booking.bookingFeeStatus === "paid" || booking.bookingFeeStatus === "partially_refunded";
  const farePaid =
    booking.fareStatus === "paid" || booking.fareStatus === "partially_paid" || booking.fareStatus === "cash_collected";
  return feePaid || farePaid;
}
