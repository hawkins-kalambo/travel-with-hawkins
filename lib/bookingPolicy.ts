// What Travel with Hawkins charges and gives back, in one place, so the
// website, the terms and both chat assistants always say the same thing.
// Agreed with the owner on 26 December 2026.

/** Travellers who cancel at least this long before departure get the fare back. */
export const FREE_CANCEL_HOURS = 24;
export const REFUND_WORKING_DAYS = 3;

/** The booking fee is charged for each seat. */
export function bookingFeeTotal(feePerSeat: number, seats: number): number {
  return Math.max(0, feePerSeat) * Math.max(1, Math.trunc(seats) || 1);
}

export const FEE_RULE = "The booking fee is charged for each seat and is separate from the bus fare.";
export const FEE_REFUND_RULE = "If you cancel, the booking fee is not refundable. If the bus company cancels the trip, you get the booking fee back too.";
export const FARE_REFUND_RULE = `You get back the bus fare you paid if the bus company cancels the trip, or if you cancel at least ${FREE_CANCEL_HOURS} hours before departure.`;
export const DATE_CHANGE_RULE = "Instead of a refund, you can move your trip to another date once, if seats are available.";
export const REFUND_TIME_RULE = `We pay refunds within ${REFUND_WORKING_DAYS} working days.`;
export const NEVER_ASK_RULE = "We never ask for your mobile money PIN, password or a one-time code.";
export const OPERATOR_CHECK = "Before a bus company goes on sale, we meet the owner, see the bus, and check its licence and insurance.";
