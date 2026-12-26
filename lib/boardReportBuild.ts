import "server-only";

import { addMonths, BOARD_COUNTS_FROM, malawiDay, readAgreed, tally, type BoardArea, type Decision } from "@/lib/board";
import { boardNumbers, boardWeeks, countedBookings, type BoardNumbers, type BoardRecords } from "@/lib/boardNumbers";
import { MOST_MONTHS, readCosts, type BoardReport } from "@/lib/boardReport";
import { entryFor, type EarningsBooking } from "@/lib/operatorEarnings";

// Puts a month's report together from the business's records. Nothing here
// reads the database, so every rule can be tested (boardReportServer.ts does
// the reading).

type Row = Record<string, unknown>;
export type ReportRecords = BoardRecords & {
  /** board_reports rows up to this month. A sent one holds that month's totals as the board saw them. */
  reports: { month: string; costs: unknown; comment?: string | null; comment_by?: string | null; data?: BoardReport | null }[];
  updates: Row[];
  meetings: Row[];
  advice: Row[];
  votes: Row[];
  ballots: Row[];
};

const str = (value: unknown) => (value == null ? "" : String(value));
const orNull = (value: unknown) => (value == null || value === "" ? null : String(value));

export const reportMonths = (month: string): string[] => {
  const oldest = addMonths(month, 1 - MOST_MONTHS);
  const months: string[] = [];
  for (let m = oldest > BOARD_COUNTS_FROM ? oldest : BOARD_COUNTS_FROM.slice(0, 7); m <= month; m = addMonths(m, 1)) months.push(m);
  return months;
};

/** Our share of car hire and airport trips, in the month each was paid. */
export function serviceCommission(all: BoardRecords, months: string[]): Record<string, number> {
  const percent = new Map(all.operators.map((o) => [str(o.id), Number(o.commission_percent ?? 10)]));
  const totals: Record<string, number> = Object.fromEntries(months.map((m) => [m, 0]));
  for (const booking of countedBookings(all)) {
    const entry = entryFor(booking as unknown as EarningsBooking, percent.get(str(booking.operator_id)) ?? 10);
    const month = entry && malawiDay(entry.at).slice(0, 7);
    if (entry && month && month in totals) totals[month] += entry.commission;
  }
  return totals;
}

export function buildReport(all: ReportRecords, month: string, now: number): BoardReport {
  const months = reportMonths(month);
  const saved = new Map(all.reports.map((r) => [r.month, r]));
  // A month the board has already seen keeps the totals it saw.
  const seen = (m: string): BoardNumbers | undefined => (m === month ? undefined : saved.get(m)?.data?.history?.at(-1));
  const history = months.map((m) => {
    const numbers = seen(m) ?? boardNumbers(all, { month: m, span: 1, now });
    return { ...numbers, previous: null, months: [] };
  });

  // Without this month's costs, the last line would compare a month with costs to one without.
  const entered = months.map((m) => ({ month: m, costs: readCosts(saved.get(m)?.costs) }));
  const names = entered.at(-1)!.costs.length ? [...new Set([...entered].reverse().flatMap((e) => e.costs.map((c) => c.name)))] : [];
  const costs = names.map((name) => ({
    name,
    byMonth: Object.fromEntries(entered.filter((e) => e.costs.length).map((e) => [e.month, e.costs.find((c) => c.name === name)?.amount ?? 0])),
  }));

  const inMonth = (value: unknown) => Boolean(value) && malawiDay(str(value)).startsWith(month);
  const ended = all.meetings.filter((m) => !m.cancelled_at && Date.parse(str(m.ends_at)) <= now).sort((a, b) => str(b.starts_at).localeCompare(str(a.starts_at)));
  const update = [...all.updates].sort((a, b) => str(b.created_at).localeCompare(str(a.created_at)))[0];
  const steps = (update?.plan_steps as string[] | undefined) ?? [];
  const own = saved.get(month);
  return {
    month,
    madeAt: new Date(now).toISOString(),
    history,
    weeks: boardWeeks(all, month),
    serviceCommission: serviceCommission(all, months),
    costs,
    comment: own?.comment ? { body: own.comment, author: own.comment_by || "The team" } : null,
    plan: steps.length > 1 ? { steps, at: Math.min(Math.max(1, Number(update.plan_at) || 1), steps.length) } : null,
    agreed: ended.map((m) => readAgreed(m.agreed)).find((list) => list.length) ?? [],
    advice: all.advice
      .filter((a) => inMonth(a.created_at) || inMonth(a.replied_at))
      .sort((a, b) => str(a.created_at).localeCompare(str(b.created_at)))
      .map((a) => ({ area: a.area as BoardArea, body: str(a.body), status: a.status as "sent" | "replied" | "done", reply: orNull(a.reply) })),
    // Only votes that have closed: an open one could be swayed by the count.
    votes: all.votes
      .filter((v) => Date.parse(str(v.closes_at)) <= now && (inMonth(v.closes_at) || inMonth(v.decided_at)))
      .sort((a, b) => str(a.closes_at).localeCompare(str(b.closes_at)))
      .map((v) => ({ question: str(v.question), result: tally(all.ballots.filter((b) => b.vote_id === v.id) as { choice: string }[]), decision: (v.decision as Decision | null) ?? null, note: orNull(v.decision_note) })),
  };
}
