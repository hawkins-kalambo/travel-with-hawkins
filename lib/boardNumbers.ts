import { addMonths, BOARD_COUNTS_FROM, malawiDay, monthName } from "@/lib/board";
import { placeLabel } from "@/lib/placeSearch";
import { universityCode } from "@/lib/journeyScene";

// Turns the business's records into totals for the board. Pure functions, so
// every number can be tested. Rules:
//   - only bookings made on or after BOARD_COUNTS_FROM;
//   - test companies and test bookings are left out everywhere;
//   - nothing in the result names a customer or shows a single payment.

type Row = Record<string, unknown>;
export type BoardRecords = {
  bookings: Row[];
  refunds: Row[];
  referrals: Row[];
  operators: Row[];
  vehicles: Row[];
  documents: Row[];
  incidents: Row[];
  reviews: Row[];
  messages: Row[];
  tickets: Row[];
  requests: Row[];
  ambassadors: Row[];
};

export type BoardNumbers = {
  from: string;
  to: string;
  /** Null in the first month: there is nothing to compare with yet. */
  previous: { from: string; to: string; bookedSeats: number; paidSeats: number; received: number; replyMinutes: number | null; ambassadorSeats: number } | null;
  months: { month: string; bookedSeats: number; paidSeats: number; received: number }[];
  bookings: { bookedSeats: number; paidSeats: number; travelledSeats: number; /** Every road, the busiest first. */ roads: { road: string; seats: number }[] };
  money: { received: number; refunds: number; commission: number; left: number };
  companies: { active: number; buses: number; busesWithPapers: number; endingSoon: { what: string; days: number }[]; incidents: number; incidentsOpen: number; rating: number | null; ratings: number };
  service: { replyMinutes: number | null; replies: number; ticketsSolved: number; ticketsOpen: number; ticketsOld: number; requests: number; requestsWaiting: number };
  ambassadors: { active: number; paidSeats: number; firstTimers: number };
};

const DAY = 86_400_000;
const PAID = ["paid", "partially_refunded", "refunded"];
const str = (value: unknown) => (value == null ? "" : String(value));
const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const sum = (rows: Row[], pick: (row: Row) => number) => rows.reduce((total, row) => total + pick(row), 0);
// bookings.created_at has no time zone and holds UTC.
const time = (value: unknown) => {
  const raw = str(value);
  return Date.parse(/(Z|[+-]\d{2}(:?\d{2})?)$/.test(raw.slice(10)) ? raw : `${raw.replace(" ", "T")}Z`);
};
const monthOf = (value: unknown) => {
  const at = time(value);
  return Number.isNaN(at) ? "" : malawiDay(at).slice(0, 7);
};
const seats = (row: Row) => Math.max(1, num(row.seats));
const isPaid = (row: Row) => str(row.booking_fee_status) === "paid" || (str(row.payment_mode) === "full_upfront" && str(row.booking_fee_status) !== "refunded" && Boolean(row.booking_fee_paid_at));

function road(row: Row): string {
  const [first = "", second = ""] = str(row.destination).split(" - ");
  const label = (place: string) => universityCode(place) ?? placeLabel(place);
  const ends = [str(row.journey_origin) || (second ? first : ""), str(row.journey_destination) || second || first].filter(Boolean).map(label);
  return ends.sort((a, b) => a.localeCompare(b)).join(" and ");
}

/**
 * The middle waiting time, in minutes, before a person on the team answered.
 * The assistant answers at once, so its replies are not waiting time: the wait
 * runs from the customer's message that nobody answered, or, when the
 * assistant had answered and handed over, from the customer's last message.
 */
export function usualReplyMinutes(messages: Row[], inPeriod: (value: unknown) => boolean): { minutes: number | null; replies: number } {
  const byConversation = new Map<string, Row[]>();
  for (const message of messages) {
    const key = str(message.conversation_id);
    const list = byConversation.get(key);
    if (list) list.push(message);
    else byConversation.set(key, [message]);
  }
  const waits: number[] = [];
  for (const list of byConversation.values()) {
    let unanswered: number | null = null;
    let last: number | null = null;
    for (const message of list.sort((a, b) => time(a.created_at) - time(b.created_at))) {
      const at = time(message.created_at);
      if (message.direction === "inbound") {
        unanswered ??= at;
        last = at;
      } else if (message.sender_id) {
        const since = unanswered ?? last;
        if (since !== null && inPeriod(message.created_at)) waits.push((at - since) / 60_000);
        unanswered = last = null;
      } else unanswered = null;
    }
  }
  if (!waits.length) return { minutes: null, replies: 0 };
  waits.sort((a, b) => a - b);
  const middle = Math.floor(waits.length / 2);
  return { minutes: Math.round(waits.length % 2 ? waits[middle] : (waits[middle - 1] + waits[middle]) / 2), replies: waits.length };
}

const FIRST_MONTH = BOARD_COUNTS_FROM.slice(0, 7);

/** The bookings the board's totals are made from: no tests, nothing from before counting began. */
export function countedBookings(all: Pick<BoardRecords, "bookings" | "operators">): Row[] {
  const testCompanies = new Set(all.operators.filter((o) => o.is_test === true).map((o) => str(o.id)));
  return all.bookings.filter((b) => b.is_test !== true && !testCompanies.has(str(b.operator_id)) && monthOf(b.created_at) >= FIRST_MONTH);
}

/** The month in weeks: 1 to 7, 8 to 14, and so on. The last one is short. */
export function boardWeeks(all: Pick<BoardRecords, "bookings" | "operators">, month: string): { label: string; bookedSeats: number; paidSeats: number; received: number }[] {
  const bookings = countedBookings(all);
  const [year, number] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return [1, 8, 15, 22, 29]
    .filter((first) => first <= days)
    .map((first) => {
      const last = Math.min(first + 6, days);
      const inWeek = (value: unknown) => {
        const at = time(value);
        if (Number.isNaN(at)) return false;
        const day = malawiDay(at);
        return day.startsWith(month) && Number(day.slice(8)) >= first && Number(day.slice(8)) <= last;
      };
      const booked = bookings.filter((b) => inWeek(b.created_at));
      return {
        label: `${first} to ${last} ${monthName(month)}`,
        bookedSeats: sum(booked, seats),
        paidSeats: sum(booked.filter(isPaid), seats),
        received: sum(bookings.filter((b) => PAID.includes(str(b.booking_fee_status)) && inWeek(b.booking_fee_paid_at)), (b) => num(b.booking_fee_amount)),
      };
    });
}

const DOCUMENT_NAMES: Record<string, string> = { operator: "A company paper", vehicle: "A bus paper", driver: "A driver's paper" };

export function boardNumbers(all: BoardRecords, options: { month: string; span: number; now: number }): BoardNumbers {
  const { month, span, now } = options;
  const start = FIRST_MONTH;
  const later = (a: string, b: string) => (a > b ? a : b);
  const from = later(addMonths(month, 1 - span), start);
  const within = (first: string, last: string) => (value: unknown) => {
    const at = monthOf(value);
    return at !== "" && at >= first && at <= last;
  };
  const inPeriod = within(from, month);

  // --- Leave out tests ---
  const testCompanies = new Set(all.operators.filter((o) => o.is_test === true).map((o) => str(o.id)));
  const real = (row: Row) => !testCompanies.has(str(row.operator_id));
  const bookings = countedBookings(all);
  const counted = new Set(bookings.map((b) => str(b.booking_id)));
  const operators = all.operators.filter((o) => o.is_test !== true && o.status === "active");
  const running = new Set(operators.map((o) => str(o.id)));

  const bookedIn = (test: (value: unknown) => boolean) => sum(bookings.filter((b) => test(b.created_at)), seats);
  const paidIn = (test: (value: unknown) => boolean) => sum(bookings.filter((b) => test(b.created_at) && isPaid(b)), seats);
  // Money counts in the month it was paid, refunded fees included; refunds are taken off below.
  const receivedIn = (test: (value: unknown) => boolean) => sum(bookings.filter((b) => PAID.includes(str(b.booking_fee_status)) && test(b.booking_fee_paid_at)), (b) => num(b.booking_fee_amount));
  const ambassadorSeatsIn = (test: (value: unknown) => boolean) => sum(bookings.filter((b) => b.ambassador_id && test(b.created_at) && isPaid(b)), seats);

  const period = bookings.filter((b) => inPeriod(b.created_at));
  const paid = period.filter(isPaid);
  const roads = new Map<string, number>();
  for (const booking of paid) {
    const name = road(booking);
    if (name) roads.set(name, (roads.get(name) ?? 0) + seats(booking));
  }

  // Someone is new when none of their earlier counted bookings was paid.
  const phone = (row: Row) => str(row.phone).replace(/\D/g, "").slice(-9);
  const before = new Set(bookings.filter((b) => monthOf(b.created_at) < from && isPaid(b)).map(phone));
  const firstTimers = new Set(paid.map(phone).filter((p) => p && !before.has(p))).size;

  const received = receivedIn(inPeriod);
  const refunds = sum(all.refunds.filter((r) => counted.has(str(r.booking_id)) && inPeriod(r.refunded_at)), (r) => num(r.paid_amount));
  const commission = sum(all.referrals.filter((r) => counted.has(str(r.booking_id)) && ["approved", "paid"].includes(str(r.commission_status)) && inPeriod(r.created_at)), (r) => num(r.commission_amount));

  // --- Bus companies and safety: as things stand today, except incidents and ratings ---
  const vehicles = all.vehicles.filter((v) => running.has(str(v.operator_id)) && !["retired", "suspended", "pending"].includes(str(v.status)));
  const papers = all.documents.filter((d) => running.has(str(d.operator_id)));
  const good = (d: Row) => ["verified", "expiring"].includes(str(d.status)) && (!d.expires_at || time(d.expires_at) > now);
  const busesWithPapers = vehicles.filter((v) => papers.some((d) => d.subject_type === "vehicle" && str(d.subject_id) === str(v.id) && good(d)) && !papers.some((d) => d.subject_type === "vehicle" && str(d.subject_id) === str(v.id) && d.status === "expired")).length;
  const endingSoon = papers
    .filter((d) => good(d) && d.expires_at && time(d.expires_at) - now <= 30 * DAY)
    .map((d) => ({ what: DOCUMENT_NAMES[str(d.subject_type)] ?? "A paper", days: Math.max(0, Math.ceil((time(d.expires_at) - now) / DAY)) }))
    .sort((a, b) => a.days - b.days);
  const incidents = all.incidents.filter((i) => real(i) && inPeriod(i.created_at));
  const reviews = all.reviews.filter((r) => real(r) && r.status === "published" && inPeriod(r.created_at));

  const replies = usualReplyMinutes(all.messages, inPeriod);
  const ticketOpen = (t: Row) => !["resolved", "closed"].includes(str(t.status).toLowerCase());
  const requests = all.requests.filter((r) => inPeriod(r.created_at));

  const previousTo = addMonths(from, -1);
  const previousFrom = later(addMonths(previousTo, 1 - span), start);
  const inPrevious = within(previousFrom, previousTo);
  const shown = later(addMonths(month, span > 6 ? -11 : -5), start);
  const months: string[] = [];
  for (let m = shown; m <= month; m = addMonths(m, 1)) months.push(m);

  return {
    from,
    to: month,
    previous:
      previousTo < start
        ? null
        : { from: previousFrom, to: previousTo, bookedSeats: bookedIn(inPrevious), paidSeats: paidIn(inPrevious), received: receivedIn(inPrevious), replyMinutes: usualReplyMinutes(all.messages, inPrevious).minutes, ambassadorSeats: ambassadorSeatsIn(inPrevious) },
    months: months.map((m) => ({ month: m, bookedSeats: bookedIn(within(m, m)), paidSeats: paidIn(within(m, m)), received: receivedIn(within(m, m)) })),
    bookings: {
      bookedSeats: sum(period, seats),
      paidSeats: sum(paid, seats),
      travelledSeats: sum(paid.filter((b) => b.boarded_at || ["Completed", "Arrived"].includes(str(b.status))), seats),
      roads: [...roads].map(([name, count]) => ({ road: name, seats: count })).sort((a, b) => b.seats - a.seats || a.road.localeCompare(b.road)),
    },
    money: { received, refunds, commission, left: received - refunds - commission },
    companies: {
      active: operators.length,
      buses: vehicles.length,
      busesWithPapers,
      endingSoon,
      incidents: incidents.length,
      incidentsOpen: incidents.filter((i) => !["resolved", "closed"].includes(str(i.status))).length,
      rating: reviews.length ? Math.round((sum(reviews, (r) => num(r.rating)) / reviews.length) * 10) / 10 : null,
      ratings: reviews.length,
    },
    service: {
      replyMinutes: replies.minutes,
      replies: replies.replies,
      ticketsSolved: all.tickets.filter((t) => !ticketOpen(t) && inPeriod(t.updated_at)).length,
      ticketsOpen: all.tickets.filter(ticketOpen).length,
      ticketsOld: all.tickets.filter((t) => ticketOpen(t) && now - time(t.created_at) > 2 * DAY).length,
      requests: requests.length,
      requestsWaiting: requests.filter((r) => r.status === "new").length,
    },
    ambassadors: { active: all.ambassadors.filter((a) => a.status === "active").length, paidSeats: ambassadorSeatsIn(inPeriod), firstTimers },
  };
}

export function waitText(minutes: number | null): string {
  if (minutes === null) return "No replies yet";
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = minutes / 60;
  return hours < 48 ? `${Math.round(hours)} ${Math.round(hours) === 1 ? "hour" : "hours"}` : `${Math.round(hours / 24)} days`;
}
