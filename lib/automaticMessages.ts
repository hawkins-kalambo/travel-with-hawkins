// Automatic messages: the rules and the wording, with no database or
// network, so they're tested directly (automaticMessages.test.ts).
// Sending is in lib/automaticMessagesServer.ts; the table and the switches
// are in db/migrations/2026_12_29_automatic_messages.sql.

import { addDays, firstName } from "@/lib/tripReviews";
import { fareDue, ticketLink } from "@/lib/tickets";
import { escapeHtml } from "@/lib/escapeHtml";

export const MESSAGE_KINDS = ["trip_reminder_24h", "trip_reminder_3h", "operator_booking_sms", "operator_booking_email", "operator_evening_summary"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export type ReminderKind = "trip_reminder_24h" | "trip_reminder_3h";
export type MessageChannel = "sms" | "email";

export const isMessageKind = (v: unknown): v is MessageKind => typeof v === "string" && (MESSAGE_KINDS as readonly string[]).includes(v);
/** The switch in feature_flags. All of them start off. */
export const switchKey = (kind: MessageKind) => `msg_${kind}`;

export const MESSAGE_INFO: Record<MessageKind, { channel: MessageChannel; to: "traveller" | "operator"; title: string; when: string }> = {
  trip_reminder_24h: { channel: "sms", to: "traveller", title: "Reminder the day before", when: "24 hours before the bus leaves, between 07:00 and 20:00" },
  trip_reminder_3h: { channel: "sms", to: "traveller", title: "Reminder 3 hours before", when: "3 hours before the bus leaves. For night buses, at 20:00 the evening before" },
  operator_booking_sms: { channel: "sms", to: "operator", title: "New paid booking, by SMS", when: "Within 5 minutes of the booking fee being paid" },
  operator_booking_email: { channel: "email", to: "operator", title: "New paid booking, by email", when: "Within 5 minutes of the booking fee being paid" },
  operator_evening_summary: { channel: "email", to: "operator", title: "Tomorrow's passengers, by email", when: "Every evening at 18:00, when there are paid passengers for the next day" },
};

const HOUR = 3_600_000;
const MINUTE = 60_000;
export const MAX_ATTEMPTS = 3;
/** Wait after the first and the second failed try. */
export const retryDelayMs = (attempts: number) => (attempts <= 1 ? 5 : 15) * MINUTE;

// ---- Malawi time (UTC+2 all year) ---------------------------------------------

const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+02:00`);
const malawiParts = (ms: number) => {
  const iso = new Date(ms + 2 * HOUR).toISOString();
  return { date: iso.slice(0, 10), hour: Number(iso.slice(11, 13)), time: iso.slice(11, 16) };
};
export const malawiDate = (ms: number) => malawiParts(ms).date;
const dayText = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");

// ---- The trip ------------------------------------------------------------------

export type Trip = {
  bookingId: string;
  name: string;
  phone: string | null;
  seats: number;
  seatNumbers: string[];
  from: string;
  to: string;
  /** Where they get on. */
  boardingPoint: string | null;
  getsOff: string | null;
  travelDate: string;
  /** When the bus leaves the start of its route, "HH:MM". */
  departureTime: string | null;
  /** How long after that it reaches the traveller's stop. */
  minutesToStop: number;
  status: string;
  departureStatus: string | null;
  feePaid: boolean;
  paidAt: string | null;
  boarded: boolean;
  fare: number;
  fareStatus: string;
  paymentMode: string | null;
  ticketCode: string | null;
  operatorId: string | null;
};

/** When the bus is at the traveller's stop, or null when no time is set. */
export function leavesAt(trip: Pick<Trip, "travelDate" | "departureTime" | "minutesToStop">): number | null {
  if (!trip.departureTime) return null;
  const start = at(trip.travelDate, trip.departureTime.slice(0, 5));
  return Number.isFinite(start) ? start + Math.max(0, trip.minutesToStop || 0) * MINUTE : null;
}

const OVER = new Set(["cancelled", "expired", "departed", "arrived", "completed"]);

/** Why a message about this booking must not go out, or null when it may. */
export function notTravelling(trip: Trip): string | null {
  if (!trip.feePaid) return "The booking fee is no longer paid";
  if (OVER.has(trip.status.toLowerCase())) return `The booking is ${trip.status.toLowerCase()}`;
  if (trip.departureStatus === "cancelled") return "The bus was cancelled";
  return null;
}

export type Window = { from: number; until: number };

/**
 * When a reminder may go out. Nobody is texted at night: the day-before
 * reminder stays between 07:00 and 20:00, and when "3 hours before" falls
 * between 21:00 and 05:00 it goes at 20:00 that evening instead. Without a
 * bus time there is only the day-before reminder, at 09:00.
 */
export function reminderWindow(kind: ReminderKind, trip: Pick<Trip, "travelDate" | "departureTime" | "minutesToStop">): Window | null {
  const leaves = leavesAt(trip);
  if (kind === "trip_reminder_24h") {
    if (leaves === null) {
      const day = addDays(trip.travelDate, -1);
      return { from: at(day, "09:00"), until: at(day, "20:00") };
    }
    const raw = malawiParts(leaves - 24 * HOUR);
    const from = Math.min(Math.max(leaves - 24 * HOUR, at(raw.date, "07:00")), at(raw.date, "20:00"));
    return { from, until: Math.min(from + 6 * HOUR, at(raw.date, "21:00")) };
  }
  if (leaves === null) return null;
  const raw = malawiParts(leaves - 3 * HOUR);
  if (raw.hour >= 5 && raw.hour < 21) return { from: leaves - 3 * HOUR, until: Math.min(leaves - 30 * MINUTE, at(raw.date, "21:30")) };
  const evening = at(raw.hour >= 21 ? raw.date : addDays(raw.date, -1), "20:00");
  return { from: evening, until: evening + 1.5 * HOUR };
}

/** Is this reminder due now? Not for someone who paid within 2 hours of it: their ticket SMS has just said the same. */
export function reminderDue(kind: ReminderKind, trip: Trip, now: number): Window | null {
  if (!trip.phone || trip.boarded || notTravelling(trip)) return null;
  const window = reminderWindow(kind, trip);
  if (!window || now < window.from || now >= window.until) return null;
  if (trip.paidAt && Date.parse(trip.paidAt) > window.from - 2 * HOUR) return null;
  return window;
}

/** 18:00 to 21:00: tomorrow's passengers go to the bus companies. */
export function summaryWindow(now: number): (Window & { tripDate: string }) | null {
  const today = malawiDate(now);
  const from = at(today, "18:00");
  const until = at(today, "21:00");
  return now >= from && now < until ? { from, until, tripDate: addDays(today, 1) } : null;
}

// ---- Wording -------------------------------------------------------------------

/** Plain letters only: one accented letter doubles the price of an SMS. */
export function smsText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014\u2192]/g, "-")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const mwk = (n: number) => `MWK ${n.toLocaleString("en-US")}`;
const seatText = (t: Pick<Trip, "seats" | "seatNumbers">) =>
  `${t.seats} seat${t.seats === 1 ? "" : "s"}${t.seatNumbers.length ? ` (${t.seatNumbers.join(", ")})` : ""}`;

/** "today at 08:00", "early tomorrow 28 Dec at 03:00", "on Mon 28 Dec". */
function whenText(trip: Trip, now: number): string {
  const leaves = leavesAt(trip);
  const date = leaves === null ? trip.travelDate : malawiDate(leaves);
  const today = malawiDate(now);
  const time = leaves === null ? "" : ` at ${malawiParts(leaves).time}`;
  if (date === today) return `today${time}`;
  const early = leaves !== null && malawiParts(leaves).hour < 5 ? "early " : "";
  // "tomorrow 29 Dec", without the weekday, keeps most reminders inside one SMS (160 letters).
  return date === addDays(today, 1) ? `${early}tomorrow ${dayText(date).replace(/^\w+ /, "")}${time}` : `on ${dayText(date)}${time}`;
}

const boardsAt = (trip: Trip) => trip.boardingPoint || trip.from;

export function reminderText(kind: ReminderKind, trip: Trip, now: number): string {
  const due = fareDue(trip);
  const hi = firstName(trip.name) ? `Hi ${firstName(trip.name)}, your` : "Your";
  const ticket = trip.ticketCode ? ` Ticket: ${ticketLink(trip.ticketCode)}` : "";
  const fare = kind === "trip_reminder_24h" && due > 0 ? ` Fare to pay: ${mwk(due)}.` : "";
  return smsText(`${hi} bus to ${trip.to} leaves ${boardsAt(trip)} ${whenText(trip, now)}.${fare}${ticket}`);
}

export function operatorBookingText(trip: Trip): string {
  const leaves = leavesAt(trip);
  const when = `${dayText(leaves === null ? trip.travelDate : malawiDate(leaves))}${leaves === null ? "" : ` ${malawiParts(leaves).time}`}`;
  return smsText(`New paid booking: ${firstName(trip.name) || "Passenger"}, ${seatText(trip)}, ${trip.from} to ${trip.to}, ${when}. Gets on at ${boardsAt(trip)}. Ref ${trip.bookingId}`);
}

const page = (heading: string, body: string) => `
  <div style="font-family:Arial,sans-serif;max-width:600px;padding:20px;line-height:1.6;color:#0B1931">
    <h2 style="color:#0D2655;margin:0 0 12px">${heading}</h2>
    ${body}
    <p style="font-size:12px;color:#5B6B85;margin-top:24px">Travel with Hawkins</p>
  </div>`;
const button = (href: string, label: string) =>
  `<p style="margin:20px 0"><a href="${href}" style="background:#0D2655;color:#ffffff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">${label}</a></p>`;

export type EmailText = { subject: string; html: string };

export function operatorBookingEmail(trip: Trip, operatorName: string, portalUrl: string): EmailText {
  const leaves = leavesAt(trip);
  const day = dayText(leaves === null ? trip.travelDate : malawiDate(leaves));
  const due = fareDue(trip);
  const rows: [string, string][] = [
    ["Passenger", trip.name || "Passenger"],
    ["Trip", `${trip.from} to ${trip.to}`],
    ["Date", `${day}${leaves === null ? "" : `, ${malawiParts(leaves).time}`}`],
    ["Seats", seatText(trip)],
    ["Gets on at", boardsAt(trip)],
    ...(trip.getsOff ? ([["Gets off at", trip.getsOff]] as [string, string][]) : []),
    ["Fare to collect", due > 0 ? mwk(due) : "Nothing, the fare is paid"],
    ["Booking", trip.bookingId],
  ];
  return {
    subject: `New paid booking: ${trip.from} to ${trip.to}, ${day}`,
    html: page(
      "New paid booking",
      `<p>Hello <b>${escapeHtml(operatorName)}</b>, a traveller has paid the booking fee and the seat is confirmed.</p>
       <table style="border-collapse:collapse;width:100%">${rows
         .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#5B6B85;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0"><b>${escapeHtml(v)}</b></td></tr>`)
         .join("")}</table>
       ${button(portalUrl, "Open your portal")}`
    ),
  };
}

export type SummaryTrip = { label: string; time: string | null; passengers: Trip[] };

/** One email with every bus of tomorrow. No phone numbers: they stay in the portal. */
export function summaryEmail(operatorName: string, tripDate: string, trips: SummaryTrip[], portalUrl: string): EmailText {
  const seats = (list: Trip[]) => list.reduce((n, p) => n + p.seats, 0);
  const total = trips.reduce((n, t) => n + seats(t.passengers), 0);
  const cell = 'style="padding:6px 10px 6px 0;border-bottom:1px solid #E1E8F2;vertical-align:top"';
  const sections = trips
    .map((t) => {
      const cash = t.passengers.reduce((n, p) => n + fareDue(p), 0);
      return `
        <h3 style="color:#0D2655;margin:20px 0 4px">${t.time ? `${t.time}, ` : ""}${escapeHtml(t.label)}</h3>
        <p style="margin:0 0 8px">${seats(t.passengers)} paid seat${seats(t.passengers) === 1 ? "" : "s"}. Fare to collect: ${mwk(cash)}</p>
        <table style="border-collapse:collapse;width:100%;font-size:14px">
          <tr style="text-align:left;color:#5B6B85"><th ${cell}>Passenger</th><th ${cell}>Seats</th><th ${cell}>Gets on</th><th ${cell}>To collect</th></tr>
          ${t.passengers
            .map((p) => `<tr><td ${cell}>${escapeHtml(p.name || "Passenger")}</td><td ${cell}>${escapeHtml(p.seatNumbers.join(", ") || String(p.seats))}</td><td ${cell}>${escapeHtml(boardsAt(p))}${p.getsOff ? `, off at ${escapeHtml(p.getsOff)}` : ""}</td><td ${cell}>${fareDue(p) > 0 ? mwk(fareDue(p)) : "Paid"}</td></tr>`)
            .join("")}
        </table>`;
    })
    .join("");
  return {
    subject: `Tomorrow, ${dayText(tripDate)}: ${total} paid seat${total === 1 ? "" : "s"}`,
    html: page(
      `Your passengers for ${dayText(tripDate)}`,
      `<p>Hello <b>${escapeHtml(operatorName)}</b>, these are the paid bookings so far. New ones may still come in, so check your portal before the bus leaves.</p>${sections}${button(portalUrl, "Open the full list")}`
    ),
  };
}

/** The made-up booking used for tests and for the examples on the admin page. */
export function sampleTrip(now: number): Trip {
  return {
    bookingId: "BK-EXAMPLE",
    name: "Grace Banda",
    phone: null,
    seats: 2,
    seatNumbers: ["12", "13"],
    from: "Mzuzu City",
    to: "Karonga",
    boardingPoint: "Mzuzu bus depot",
    getsOff: null,
    travelDate: addDays(malawiDate(now), 1),
    departureTime: "08:00",
    minutesToStop: 0,
    status: "Confirmed",
    departureStatus: "published",
    feePaid: true,
    paidAt: null,
    boarded: false,
    fare: 40000,
    fareStatus: "unpaid",
    paymentMode: "standard",
    ticketCode: "Example_code",
    operatorId: null,
  };
}
