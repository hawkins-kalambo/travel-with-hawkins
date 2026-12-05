import { calcBookingRevenue } from "@/lib/bookingRevenue";
import type { BookingRecord } from "@/lib/bookingTypes";

// Pure helpers for the admin Bookings page: grouping by trip / operator /
// date, money totals per group, quick date ranges, and the CSV download.
// Kept free of React and Supabase so they can be tested directly.

export type GroupBy = "trip" | "operator" | "date" | "none";
export const GROUP_BY_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: "trip", label: "Trip" },
  { value: "operator", label: "Operator" },
  { value: "date", label: "Travel date" },
  { value: "none", label: "No grouping" },
];

export type DatePreset = "all" | "today" | "tomorrow" | "week" | "month" | "upcoming" | "custom";
export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "all", label: "All dates" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "upcoming", label: "Today onwards" },
  { value: "custom", label: "Pick dates" },
];

export type DepartureInfo = { departureTime?: string | null; busName?: string | null; registration?: string | null };

export type BookingContext = {
  operatorNames: Record<string, string>;
  departures: Record<string, DepartureInfo>;
};

type Booking = BookingRecord & { operatorId?: string };

const INACTIVE_STATUSES = new Set(["Cancelled", "Expired"]);

export function isActiveBooking(booking: Pick<BookingRecord, "status">): boolean {
  return !INACTIVE_STATUSES.has(String(booking.status ?? ""));
}

// ---------- dates (Malawi time) ----------

export function malawiToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Blantyre", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Inclusive [from, to] range of travel dates; null bound means open.
export function dateRangeFor(
  preset: DatePreset,
  today: string,
  custom: { from?: string; to?: string } = {},
): { from: string | null; to: string | null } {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "tomorrow": {
      const tomorrow = addDays(today, 1);
      return { from: tomorrow, to: tomorrow };
    }
    case "week": {
      // Monday to Sunday of the current week.
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
      const monday = addDays(today, -((weekday + 6) % 7));
      return { from: monday, to: addDays(monday, 6) };
    }
    case "month": {
      const first = `${today.slice(0, 7)}-01`;
      const next = new Date(`${first}T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + 1);
      return { from: first, to: addDays(next.toISOString().slice(0, 10), -1) };
    }
    case "upcoming":
      return { from: today, to: null };
    case "custom":
      return { from: custom.from || null, to: custom.to || null };
    default:
      return { from: null, to: null };
  }
}

export function inDateRange(travelDate: string | undefined, range: { from: string | null; to: string | null }): boolean {
  if (!range.from && !range.to) return true;
  if (!travelDate) return false;
  const day = travelDate.slice(0, 10);
  if (range.from && day < range.from) return false;
  if (range.to && day > range.to) return false;
  return true;
}

// ---------- route ----------

// Newer bookings carry journeyOrigin/journeyDestination; older ones only a
// "From - To" destination string.
export function bookingRoute(booking: Pick<BookingRecord, "journeyOrigin" | "journeyDestination" | "destination">): {
  from: string;
  to: string;
  label: string;
} {
  const origin = booking.journeyOrigin?.trim();
  const destination = booking.journeyDestination?.trim();
  if (origin && destination) return { from: origin, to: destination, label: `${origin} → ${destination}` };

  const text = (booking.destination ?? "").trim();
  const parts = text.split(" - ").map((part) => part.trim());
  if (parts.length === 2 && parts[0] && parts[1]) return { from: parts[0], to: parts[1], label: `${parts[0]} → ${parts[1]}` };
  return { from: "", to: text, label: text || "Unknown route" };
}

// ---------- totals ----------

export type BookingTotals = {
  bookings: number;
  seats: number;
  collected: number;
  fareUnpaid: number;
  cancelled: number;
};

export function totalsFor(bookings: Booking[]): BookingTotals {
  const totals: BookingTotals = { bookings: 0, seats: 0, collected: 0, fareUnpaid: 0, cancelled: 0 };
  for (const booking of bookings) {
    totals.collected += calcBookingRevenue(booking).total;
    if (!isActiveBooking(booking)) {
      totals.cancelled += 1;
      continue;
    }
    const seats = booking.seats || 1;
    totals.bookings += 1;
    totals.seats += seats;
    const farePaid = booking.fareStatus === "paid" || booking.fareStatus === "cash_collected" || booking.fareStatus === "refunded";
    if (!farePaid && typeof booking.fare === "number" && booking.fare > 0) totals.fareUnpaid += booking.fare * seats;
  }
  return totals;
}

// ---------- grouping ----------

export type BookingGroup<T extends Booking> = {
  key: string;
  title: string;
  subtitle: string;
  sortKey: string;
  bookings: T[];
  totals: BookingTotals;
};

export function operatorName(operatorId: string | undefined, context: BookingContext): string {
  if (!operatorId) return "No operator";
  return context.operatorNames[operatorId] ?? "Unknown operator";
}

function formatDay(isoDate: string | undefined): string {
  if (!isoDate) return "No date";
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function describeGroup(groupBy: GroupBy, booking: Booking, context: BookingContext) {
  const day = booking.travelDate?.slice(0, 10) ?? "";
  const route = bookingRoute(booking);
  const operator = operatorName(booking.operatorId, context);

  if (groupBy === "operator") {
    return { key: `op:${booking.operatorId ?? "none"}`, title: operator, subtitle: "", sortKey: operator.toLowerCase() };
  }
  if (groupBy === "date") {
    return { key: `date:${day}`, title: formatDay(day), subtitle: "", sortKey: day };
  }

  // Trip: a scheduled departure when the traveller picked a bus, otherwise
  // the same date + route + operator.
  const departure = booking.departureId ? context.departures[booking.departureId] : undefined;
  const bus = departure?.busName || departure?.registration;
  const time = departure?.departureTime ? departure.departureTime.slice(0, 5) : "";
  const key = booking.departureId
    ? `dep:${booking.departureId}`
    : `trip:${day}|${route.label.toLowerCase()}|${booking.operatorId ?? ""}`;
  const subtitle = [formatDay(day), time, operator, bus].filter(Boolean).join(" · ");
  return { key, title: route.label, subtitle, sortKey: `${day} ${time || "99:99"} ${route.label.toLowerCase()}` };
}

export function groupBookings<T extends Booking>(bookings: T[], groupBy: GroupBy, context: BookingContext): BookingGroup<T>[] {
  if (groupBy === "none") return [];

  const groups = new Map<string, Omit<BookingGroup<T>, "totals">>();
  for (const booking of bookings) {
    const info = describeGroup(groupBy, booking, context);
    const existing = groups.get(info.key);
    if (existing) existing.bookings.push(booking);
    else groups.set(info.key, { ...info, bookings: [booking] });
  }

  const list = [...groups.values()].map((group) => ({ ...group, totals: totalsFor(group.bookings) }));
  // Operators A–Z; trips and dates newest travel date first.
  list.sort((a, b) => (groupBy === "operator" ? a.sortKey.localeCompare(b.sortKey) : b.sortKey.localeCompare(a.sortKey)));
  return list;
}

// ---------- CSV ----------

function csvCell(value: unknown): string {
  const text = value === undefined || value === null ? "" : String(value);
  // Guard against spreadsheet formula injection from customer-typed fields.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const CSV_HEADERS = [
  "Booking ID",
  "Operator",
  "Travel date",
  "From",
  "To",
  "Bus",
  "Name",
  "Phone",
  "Student ID",
  "Seats",
  "Journey status",
  "Fare per seat (MWK)",
  "Fare status",
  "Fare method",
  "Fare collected (MWK)",
  "Booking fee (MWK)",
  "Booking fee status",
  "Total collected (MWK)",
  "Booked at",
];

export function bookingsToCsv(bookings: Booking[], context: BookingContext): string {
  const rows = bookings.map((booking) => {
    const route = bookingRoute(booking);
    const revenue = calcBookingRevenue(booking);
    const departure = booking.departureId ? context.departures[booking.departureId] : undefined;
    return [
      booking.bookingId,
      operatorName(booking.operatorId, context),
      booking.travelDate?.slice(0, 10),
      route.from,
      route.to,
      departure?.busName || departure?.registration || "",
      booking.name,
      booking.phone,
      booking.studentId,
      booking.seats || 1,
      booking.status,
      booking.fare ?? "",
      booking.fareStatus ?? "unpaid",
      booking.farePaymentMethod ?? "",
      revenue.ticketRevenue,
      booking.bookingFeeAmount ?? "",
      booking.bookingFeeStatus ?? "unpaid",
      revenue.total,
      booking.createdAt,
    ];
  });
  return [CSV_HEADERS, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
