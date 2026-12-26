import { addMonths, BOARD_COUNTS_FROM, malawiDay, monthName, type AgreedItem, type BoardArea, type Decision, type Tally } from "@/lib/board";
import { waitText, type BoardNumbers } from "@/lib/boardNumbers";
import { universityTown } from "@/lib/journeyScene";
import { findPlace } from "@/lib/malawiPlaces";

// What goes into the monthly report for the board. The PDF and the two Excel
// files are drawn from this one object, so they can never disagree. The words
// are written from the numbers by fixed rules, not by an AI.

export type BoardReport = {
  /** "2027-03" */
  month: string;
  madeAt: string;
  /** Made-up numbers, to show the design. Written on every page. */
  sample?: boolean;
  /** Opened by the team before the board has it. */
  draft?: boolean;
  /** One entry a month, oldest first, ending with this month. */
  history: BoardNumbers[];
  weeks: { label: string; bookedSeats: number; paidSeats: number; received: number }[];
  /** Our share of car hire and airport trips, by month. */
  serviceCommission: Record<string, number>;
  /** What the team typed in. Without it, the report says it is not the profit. */
  costs: { name: string; byMonth: Record<string, number> }[];
  comment: { body: string; author: string } | null;
  plan: { steps: string[]; at: number } | null;
  agreed: AgreedItem[];
  advice: { area: BoardArea; body: string; status: "sent" | "replied" | "done"; reply: string | null }[];
  votes: { question: string; result: Tally; decision: Decision | null; note: string | null }[];
};

/** How many months a report looks back, this one included. */
export const MOST_MONTHS = 12;
export const MOST_COSTS = 8;
/** The costs the form starts with; the team can rename them and add others. */
export const USUAL_COSTS = ["SMS and WhatsApp", "Internet, website", "Marketing"];

export type MonthCost = { name: string; amount: number };
/** What the team typed in: whole kwacha, one line for each name. */
export function readCosts(value: unknown): MonthCost[] {
  const costs = new Map<string, number>();
  for (const row of Array.isArray(value) ? value : []) {
    const name = typeof row?.name === "string" ? row.name.trim().replace(/\s+/g, " ").slice(0, 60) : "";
    const amount = Math.round(Number(row?.amount));
    if (name && Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000) costs.set(name, (costs.get(name) ?? 0) + amount);
  }
  return [...costs].map(([name, amount]) => ({ name, amount })).slice(0, MOST_COSTS);
}

/** The month whose report is due: the last one that has ended, once counting has begun. */
export function dueMonth(now: number): string | null {
  const month = addMonths(malawiDay(now).slice(0, 7), -1);
  return month >= BOARD_COUNTS_FROM.slice(0, 7) ? month : null;
}
/** The team sees a month's report from the 1st; the board gets it on the 3rd. */
export const readyDay = (month: string) => `${addMonths(month, 1)}-01`;
export const sendDay = (month: string) => `${addMonths(month, 1)}-03`;

/** The booking name of a town or campus as the totals write it: "Mzuzu" and "MZUNI" are both Mzuzu City. */
const townOf = (label: string): string | null => (findPlace(label) ?? findPlace(`${label} City`))?.name ?? universityTown(`(${label})`);
/** The month's paid seats, from town to town, for the map. */
export function travelledRoads(numbers: BoardNumbers): { from: string; to: string; seats: number }[] {
  return numbers.bookings.roads.flatMap(({ road, seats }) => {
    const [from, to] = road.split(" and ").map(townOf);
    return from && to && from !== to ? [{ from, to, seats }] : [];
  });
}

/** Which of the months shown have no costs, when this month has. */
export function costsNote(report: BoardReport): string {
  if (!report.costs.length) return "";
  const missing = report.history.map((n) => n.to).filter((month) => report.costs.every((cost) => cost.byMonth[month] === undefined));
  return missing.length ? `No costs were entered for ${missing.map(fullMonth).join(", ")}. ` : "";
}

export const fullMonth = (month: string) => `${monthName(month)} ${month.slice(0, 4)}`;
export const kwacha = (value: number) => `${value < 0 ? "-" : ""}MWK ${Math.abs(value).toLocaleString("en-US")}`;
const many = (count: number, one: string, more = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : more}`;

export type MonthMoney = { month: string; fees: number; service: number; totalIn: number; refunds: number; commission: number; costs: number; totalOut: number; left: number };
export function moneyByMonth(report: BoardReport): MonthMoney[] {
  return report.history.map((n) => {
    const service = report.serviceCommission[n.to] ?? 0;
    const costs = report.costs.reduce((sum, cost) => sum + (cost.byMonth[n.to] ?? 0), 0);
    const totalIn = n.money.received + service;
    const totalOut = n.money.refunds + n.money.commission + costs;
    return { month: n.to, fees: n.money.received, service, totalIn, refunds: n.money.refunds, commission: n.money.commission, costs, totalOut, left: totalIn - totalOut };
  });
}

export function headline(report: BoardReport): string {
  const paid = report.history.map((n) => n.bookings.paidSeats);
  const now = paid.at(-1) ?? 0;
  const before = paid.slice(0, -1);
  const seats = `${many(now, "seat")} paid`;
  if (!before.length) return `${seats} in our first month`;
  if (now > Math.max(...before)) return `${seats}, our best month ${before.length >= MOST_MONTHS - 1 ? "in a year" : "so far"}`;
  const last = before.at(-1)!;
  return now === last ? `${seats}, the same as ${monthName(addMonths(report.month, -1))}` : `${seats}, ${Math.abs(now - last)} ${now > last ? "more" : "fewer"} than ${monthName(addMonths(report.month, -1))}`;
}

/** What went well and what needs care, by the same rules every month. */
export function highlights(report: BoardReport): { well: string[]; care: string[] } {
  const n = report.history.at(-1)!;
  const p = report.history.at(-2);
  const last = monthName(addMonths(report.month, -1));
  const money = moneyByMonth(report).at(-1)!;
  const share = (x: BoardNumbers) => (x.bookings.bookedSeats ? Math.round((x.bookings.paidSeats / x.bookings.bookedSeats) * 100) : null);
  const [now, before] = [share(n), p ? share(p) : null];
  const well: string[] = [];
  const care: string[] = [];
  if (now !== null) {
    const text = `${now}% of booked seats were paid${before !== null && before !== now ? `, ${now > before ? "up" : "down"} from ${before}% in ${last}` : ""}.`;
    (now >= 60 || (before !== null && now > before) ? well : care).push(text);
    const unpaid = n.bookings.bookedSeats - n.bookings.paidSeats;
    if (now < 75 && unpaid) care.push(`${many(unpaid, "booked seat")} ${unpaid === 1 ? "was" : "were"} never paid.`);
  }
  if (p && money.fees > p.money.received) well.push(`Booking fees grew by ${kwacha(money.fees - p.money.received)}.`);
  if (p && money.fees < p.money.received) care.push(`Booking fees fell by ${kwacha(p.money.received - money.fees)}.`);
  if (report.costs.length && money.left < 0) care.push(`We spent ${kwacha(-money.left)} more than came in.`);
  if (n.service.replyMinutes !== null) {
    const quicker = p?.service.replyMinutes != null ? p.service.replyMinutes - n.service.replyMinutes : 0;
    if (n.service.replyMinutes <= 30 || quicker > 0) well.push(`Customers usually wait ${waitText(n.service.replyMinutes)} for a reply${quicker > 0 ? `, ${quicker} min faster than in ${last}` : ""}.`);
    else care.push(`Customers usually wait ${waitText(n.service.replyMinutes)} for a reply.`);
  }
  if (n.companies.incidents === 0) well.push("No incidents on the road.");
  if (n.companies.incidentsOpen) care.push(`${many(n.companies.incidentsOpen, "incident")} still open.`);
  if (n.companies.buses > n.companies.busesWithPapers) care.push(`${many(n.companies.buses - n.companies.busesWithPapers, "bus", "buses")} without valid papers.`);
  if (n.companies.endingSoon.length) care.push(`${many(n.companies.endingSoon.length, "paper")} ${n.companies.endingSoon.length === 1 ? "ends" : "end"} in the next 30 days.`);
  if (n.service.ticketsOld) care.push(`${many(n.service.ticketsOld, "complaint")} older than 2 days.`);
  return { well: well.slice(0, 4), care: care.slice(0, 4) };
}

/** What the board portal shows about a report before it is opened. */
export function summarise(report: BoardReport) {
  const n = report.history.at(-1)!;
  const money = moneyByMonth(report).at(-1)!;
  return {
    month: report.month,
    headline: headline(report),
    totalIn: money.totalIn,
    left: money.left,
    withCosts: report.costs.length > 0,
    travelledSeats: n.bookings.travelledSeats,
    incidents: n.companies.incidents,
    roads: travelledRoads(n),
    comment: report.comment,
  };
}
export type ReportSummary = ReturnType<typeof summarise>;
