// B6/E8: how many seats a departure has left. Mirrors the reserved-seat rule
// inside create_capacity_checked_booking()
// (db/migrations/2026_12_05_reconcile_capacity_booking.sql), which stays the
// real guard against overbooking — this is for display only:
//   - Cancelled and Expired bookings hold no seat;
//   - an unpaid hold whose deadline (booking_expires_at) has passed holds no
//     seat either, even before a cron flips its status.
// Keep the two in step if either changes.

export type SeatBooking = {
  seats?: number | null;
  status?: string | null;
  bookingFeeStatus?: string | null;
  bookingExpiresAt?: string | null;
};

export const FALLBACK_CAPACITY = 15;

export function holdsSeat(booking: SeatBooking, now: Date = new Date()): boolean {
  const status = String(booking.status ?? "booked").toLowerCase();
  if (status === "cancelled" || status === "expired") return false;
  const feePaid = booking.bookingFeeStatus === "paid";
  if (!feePaid && booking.bookingExpiresAt) {
    const deadline = Date.parse(booking.bookingExpiresAt);
    if (!Number.isNaN(deadline) && deadline < now.getTime()) return false;
  }
  return true;
}

export function countReservedSeats(bookings: SeatBooking[], now: Date = new Date()): number {
  return bookings.reduce((total, booking) => (holdsSeat(booking, now) ? total + Math.max(1, Number(booking.seats) || 1) : total), 0);
}

// The capacity a departure gets when the web flow first creates it — same
// order as get_or_create_route_departure(): the route's own capacity, then
// settings.max_seats, then 15.
export function resolveDefaultCapacity(routeCapacity: unknown, settingsMaxSeats: unknown): number {
  const route = Number(routeCapacity);
  if (Number.isFinite(route) && route > 0) return Math.floor(route);
  const settings = Number(settingsMaxSeats);
  if (Number.isFinite(settings) && settings > 0) return Math.floor(settings);
  return FALLBACK_CAPACITY;
}

export function seatsLeft(capacity: number, reserved: number): number {
  return Math.max(0, capacity - reserved);
}
