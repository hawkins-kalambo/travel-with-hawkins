// Bus fares are per person: a booking's fare is the route's one-seat fare
// times the seats booked. (Taxi fares and transfers are per vehicle and car
// hire is per day; they don't use this.) The booking fee is separate and is
// charged once per booking.

/** Total bus fare for a booking, or undefined when the route has no usable fare. */
export function busFareForSeats(farePerSeat: unknown, seats: unknown): number | undefined {
  const perSeat = Number(farePerSeat);
  if (!Number.isFinite(perSeat) || perSeat <= 0) return undefined;
  const count = Number(seats);
  const safeSeats = Number.isInteger(count) && count >= 1 ? count : 1;
  return Math.round(perSeat * safeSeats);
}
