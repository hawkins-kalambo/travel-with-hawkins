// Tickets and boarding: the rules, with no database or network, shared by
// the server and the conductor's phone (which works offline). Tested in
// tickets.test.ts. See db/migrations/2026_12_22c_tickets_and_boarding.sql.

export const TICKET_CODE = /^[A-Za-z0-9_-]{12}$/;
const BOOKING_ID = /^(BK|TWH)-[A-Z0-9-]{3,40}$/i;

export function siteBase(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.travelwithhawkins.com").replace(/\/+$/, "");
}

export const ticketLink = (code: string) => `${siteBase()}/t/${code}`;

/**
 * What the conductor scanned or typed: a ticket code (from the QR's link or
 * typed), or a booking ID typed by hand. Anything else is not a ticket.
 */
export function readTicketInput(raw: string): { kind: "code"; code: string } | { kind: "bookingId"; bookingId: string } | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const fromLink = text.match(/\/t\/([A-Za-z0-9_-]{12})(?:[/?#].*)?$/);
  if (fromLink) return { kind: "code", code: fromLink[1] };
  if (TICKET_CODE.test(text)) return { kind: "code", code: text };
  const id = text.toUpperCase().replace(/\s+/g, "");
  if (BOOKING_ID.test(id)) return { kind: "bookingId", bookingId: id };
  return null;
}

export type BoardingPassenger = {
  bookingId: string;
  ticketCode: string | null;
  name: string;
  seats: number;
  seatNumbers: string[];
  boardingStop: string | null;
  /** Where they get off, when it is before the end of the route. */
  getsOff?: string | null;
  status: string;
  bookingFeeStatus: string;
  paymentMode: string | null;
  fareStatus: string;
  /** Per-seat fare (whole booking for visitor full_upfront bookings). */
  fare: number;
  boardedAt: string | null;
  /** Bought at the bus company's own office, not with us. */
  office?: boolean;
};

const GONE = new Set(["cancelled", "expired"]);
export const farePaid = (p: Pick<BoardingPassenger, "fareStatus">) => p.fareStatus === "paid" || p.fareStatus === "cash_collected";

/** The fare the conductor still has to collect in cash, in MWK. */
export function fareDue(p: Pick<BoardingPassenger, "fareStatus" | "fare" | "seats" | "paymentMode">): number {
  if (farePaid(p)) return 0;
  const fare = Math.max(0, Number(p.fare) || 0);
  return p.paymentMode === "full_upfront" ? fare : fare * Math.max(1, Number(p.seats) || 1);
}

export type BoardingCheck =
  | { ok: true; alreadyBoarded: boolean; fareDue: number }
  | { ok: false; reason: string };

/** Can this passenger get on? Cancelled or unconfirmed bookings can't. */
export function checkBoarding(p: BoardingPassenger): BoardingCheck {
  if (GONE.has(p.status.toLowerCase())) return { ok: false, reason: `This booking is ${p.status.toLowerCase()}.` };
  const confirmed = p.bookingFeeStatus === "paid" || p.paymentMode === "full_upfront" || farePaid(p);
  if (!confirmed) return { ok: false, reason: "The booking fee isn't paid, so this seat isn't confirmed. The passenger can pay from the link in their SMS." };
  return { ok: true, alreadyBoarded: Boolean(p.boardedAt), fareDue: fareDue(p) };
}

// ---- Offline queue -------------------------------------------------------------
// The conductor's taps are kept in order on the phone and sent when there is
// signal. Every tap is safe to send twice: boarding and cash are only recorded once.

export type BoardingAction = { id: string; type: "board" | "cash"; bookingId: string; departureId: string; at: string };

/** The passenger list as the conductor sees it after the taps not yet sent. */
export function applyPending(passengers: BoardingPassenger[], pending: BoardingAction[]): BoardingPassenger[] {
  return passengers.map((p) => {
    let next = p;
    for (const action of pending) {
      if (action.bookingId !== p.bookingId) continue;
      if (action.type === "board" && !next.boardedAt) next = { ...next, boardedAt: action.at };
      if (action.type === "cash" && !farePaid(next)) next = { ...next, fareStatus: "cash_collected" };
    }
    return next;
  });
}

export function findPassenger(passengers: BoardingPassenger[], input: ReturnType<typeof readTicketInput>): BoardingPassenger | null {
  if (!input) return null;
  if (input.kind === "code") return passengers.find((p) => p.ticketCode === input.code) ?? null;
  return passengers.find((p) => p.bookingId.toUpperCase() === input.bookingId) ?? null;
}

export function parseBoardingActions(value: unknown): BoardingAction[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 200) return null;
  const out: BoardingAction[] = [];
  for (const raw of value) {
    const a = (raw ?? {}) as Record<string, unknown>;
    const type = a.type === "board" || a.type === "cash" ? a.type : null;
    const id = typeof a.id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(a.id) ? a.id : null;
    const bookingId = typeof a.bookingId === "string" ? a.bookingId.trim() : "";
    const departureId = typeof a.departureId === "string" ? a.departureId.trim() : "";
    const at = typeof a.at === "string" && !Number.isNaN(Date.parse(a.at)) ? new Date(a.at).toISOString() : null;
    if (!type || !id || !bookingId || !departureId || !at) return null;
    out.push({ id, type, bookingId, departureId, at });
  }
  return out;
}
