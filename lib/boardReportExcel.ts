import { BOARD_AREAS, DECISIONS, fullDay, monthName } from "@/lib/board";
import { costsNote, fullMonth, moneyByMonth, type BoardReport, type MonthMoney } from "@/lib/boardReport";
import type { BoardNumbers } from "@/lib/boardNumbers";
import { columnLetter, workbook, type Cell, type LookName, type Sheet } from "@/lib/xlsx";

// The two Excel files of the monthly report. Totals are formulas, so anyone
// can click one and see how it was worked out.

const t = (value: string | number | null, look: LookName = "plain"): Cell => ({ value, look });
const f = (formula: string, value: number, look: LookName): Cell => ({ formula, value, look });
const AUTHOR = "Travel with Hawkins";
const sampleRow = (report: BoardReport): Cell[][] => (report.sample ? [[t("SAMPLE: these numbers are made up, to show the design.", "warning")]] : []);
const sum = <T,>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);

/** Months across, one row for each line, and a total column. */
export function financialReport(report: BoardReport): Buffer {
  const money = moneyByMonth(report);
  const months = money.length;
  const lastMonth = columnLetter(months);
  const totalColumn = columnLetter(months + 1);
  const rows: Cell[][] = [[t("Financial report", "title")], [t(`${fullMonth(money[0].month)} to ${fullMonth(report.month)}, in MWK. Made on ${fullDay(report.madeAt)}.`, "subtitle")], ...sampleRow(report), []];
  const at = () => rows.length + 1;
  const line = (name: string, pick: (m: MonthMoney) => number) => {
    const row = at();
    rows.push([t(name, "text"), ...money.map((m) => t(pick(m), "money")), f(`SUM(B${row}:${lastMonth}${row})`, sum(money, pick), "money")]);
    return row;
  };
  const total = (name: string, formula: (column: string) => string, pick: (m: MonthMoney) => number, key = false) => {
    const row = at();
    const look: LookName = key ? "keyMoney" : "totalMoney";
    rows.push([t(name, key ? "keyText" : "totalText"), ...money.map((m, i) => f(formula(columnLetter(i + 1)), pick(m), look)), f(formula(totalColumn), sum(money, pick), look)]);
    return row;
  };
  const section = (name: string) => rows.push([t(name, "section"), ...Array.from({ length: months + 1 }, () => t(null, "section"))]);

  const head = at();
  rows.push([t("", "head"), ...money.map((m) => t(`${monthName(m.month, "short")} ${m.month.slice(0, 4)}`, "headRight")), t("Total", "headRight")]);
  section("Money in");
  const firstIn = line("Booking fees", (m) => m.fees);
  const lastIn = line("Commission from car hire and airport trips", (m) => m.service);
  const totalIn = total("Total money in", (c) => `SUM(${c}${firstIn}:${c}${lastIn})`, (m) => m.totalIn);
  section("Money out");
  const firstOut = line("Refunds to travellers", (m) => m.refunds);
  let lastOut = line("Commission to ambassadors", (m) => m.commission);
  for (const cost of report.costs) lastOut = line(cost.name, (m) => cost.byMonth[m.month] ?? 0);
  const totalOut = total("Total money out", (c) => `SUM(${c}${firstOut}:${c}${lastOut})`, (m) => m.totalOut);
  total(report.costs.length ? "Left at the end of the month" : "Left after refunds and commission", (c) => `${c}${totalIn}-${c}${totalOut}`, (m) => m.left, true);
  rows.push([]);
  const chartTop = rows.length;
  const summary: Sheet = {
    name: "Money by month",
    widths: [44, ...money.map(() => 14), 15],
    rows,
    frozenRows: head,
    heights: { 0: 28 },
    landscape: true,
    merges: report.sample ? [`A3:${totalColumn}3`] : [],
    chart: { title: "Money in and money out", labels: `B${head}:${lastMonth}${head}`, series: [{ name: "Money in", values: `B${totalIn}:${lastMonth}${totalIn}`, color: "0D2655" }, { name: "Money out", values: `B${totalOut}:${lastMonth}${totalOut}`, color: "F56600" }], from: [0, chartTop], to: [months + 2, chartTop + 17] },
  };

  const weeks = report.weeks;
  const start = 4 + (report.sample ? 1 : 0);
  const end = start + weeks.length;
  const week: Sheet = {
    name: "Weeks",
    widths: [26, 16, 16, 16, 20],
    frozenRows: start,
    heights: { 0: 28 },
    merges: report.sample ? ["A3:E3"] : [],
    rows: [
      [t(`Weeks of ${fullMonth(report.month)}`, "title")],
      [t("Booking fees by the day they were paid", "subtitle")],
      ...sampleRow(report),
      [],
      [t("Week", "head"), t("Seats booked", "headRight"), t("Seats paid", "headRight"), t("Paid share", "headRight"), t("Booking fees, MWK", "headRight")],
      ...weeks.map((w, i): Cell[] => [t(w.label, "text"), t(w.bookedSeats, "count"), t(w.paidSeats, "count"), f(`IF(B${start + 1 + i}=0,0,C${start + 1 + i}/B${start + 1 + i})`, w.bookedSeats ? w.paidSeats / w.bookedSeats : 0, "percent"), t(w.received, "money")]),
      [t("Total", "totalText"), f(`SUM(B${start + 1}:B${end})`, sum(weeks, (w) => w.bookedSeats), "totalCount"), f(`SUM(C${start + 1}:C${end})`, sum(weeks, (w) => w.paidSeats), "totalCount"), t(null, "totalText"), f(`SUM(E${start + 1}:E${end})`, sum(weeks, (w) => w.received), "totalMoney")],
    ],
  };

  const notes: [string, string][] = [
    ["Booking fees", "What travellers paid us to keep their seats, counted in the month they paid."],
    ["Commission from car hire and airport trips", "Our share of trips paid through us. Bus fares carry no commission."],
    ["Bus fares", "Not in this file. They belong to the bus companies."],
    ["Refunds", "Counted in the month we paid them back."],
    ["Commission to ambassadors", "Approved or paid commission on seats that travellers paid for."],
    ["Other costs", report.costs.length ? `Typed in by the team each month. ${costsNote(report)}`.trim() : "Not entered yet, so the last line is not the profit."],
    ["Left out", "Bookings before 1 January 2027, test companies and test bookings."],
    ["Privacy", "Totals only. No names, phone numbers or single payments."],
  ];
  const about: Sheet = { name: "How we count", widths: [44, 80], heights: { 0: 28 }, rows: [[t("How we count", "title")], [], ...notes.map(([a, b]): Cell[] => [t(a, "text"), t(b, "text")])] };
  return workbook([summary, week, about], { title: `Financial report, ${fullMonth(report.month)}`, author: AUTHOR });
}

export function progressReport(report: BoardReport): Buffer {
  const { history } = report;
  const months = history.length;
  const lastMonth = columnLetter(months);
  const rows: Cell[][] = [[t("Progress report", "title")], [t(`${fullMonth(history[0].to)} to ${fullMonth(report.month)}. Made on ${fullDay(report.madeAt)}.`, "subtitle")], ...sampleRow(report), []];
  const head = rows.length + 1;
  rows.push([t("", "head"), ...history.map((n) => t(`${monthName(n.to, "short")} ${n.to.slice(0, 4)}`, "headRight"))]);
  const section = (name: string) => rows.push([t(name, "section"), ...history.map(() => t(null, "section"))]);
  const line = (name: string, pick: (n: BoardNumbers) => number | null, look: LookName = "count") => {
    rows.push([t(name, "text"), ...history.map((n) => (pick(n) === null ? t("none yet", "right") : t(pick(n), look)))]);
    return rows.length;
  };
  section("Bookings");
  const booked = line("Seats booked", (n) => n.bookings.bookedSeats);
  const paid = line("Seats paid", (n) => n.bookings.paidSeats);
  rows.push([t("Share of booked seats paid", "text"), ...history.map((n, i) => f(`IF(${columnLetter(i + 1)}${booked}=0,0,${columnLetter(i + 1)}${paid}/${columnLetter(i + 1)}${booked})`, n.bookings.bookedSeats ? n.bookings.paidSeats / n.bookings.bookedSeats : 0, "percent"))]);
  line("Seats travelled", (n) => n.bookings.travelledSeats);
  line("First-time travellers", (n) => n.ambassadors.firstTimers);
  section("Bus companies and safety");
  line("Active companies", (n) => n.companies.active);
  line("Buses", (n) => n.companies.buses);
  line("Buses with valid papers", (n) => n.companies.busesWithPapers);
  line("Incidents", (n) => n.companies.incidents);
  line("Traveller rating, out of 5", (n) => n.companies.rating, "one");
  section("Customer service");
  line("Usual time to reply, minutes", (n) => n.service.replyMinutes);
  line("Complaints solved", (n) => n.service.ticketsSolved);
  line("Complaints open at the end", (n) => n.service.ticketsOpen);
  line("Taxi, car and tour requests", (n) => n.service.requests);
  section("Ambassadors");
  line("Active ambassadors", (n) => n.ambassadors.active);
  line("Paid seats they brought", (n) => n.ambassadors.paidSeats);
  rows.push([]);
  const chartTop = rows.length;
  const numbers: Sheet = {
    name: "Progress by month",
    widths: [36, ...history.map(() => 14)],
    rows,
    frozenRows: head,
    heights: { 0: 28 },
    merges: report.sample ? [`A3:${columnLetter(Math.max(3, months))}3`] : [],
    chart: { title: "Seats booked and seats paid", labels: `B${head}:${lastMonth}${head}`, series: [{ name: "Booked", values: `B${booked}:${lastMonth}${booked}`, color: "C3CFE1" }, { name: "Paid", values: `B${paid}:${lastMonth}${paid}`, color: "0D2655" }], from: [0, chartTop], to: [Math.max(5, months + 1), chartTop + 17] },
  };
  const list = (name: string, title: string, headers: string[], widths: number[], body: (string | number)[][], none: string): Sheet => ({
    name,
    widths,
    heights: { 0: 28 },
    frozenRows: 3,
    landscape: true,
    rows: [[t(title, "title")], [], headers.map((h, i) => t(h, typeof body[0]?.[i] === "number" ? "headRight" : "head")), ...(body.length ? body : [[none]]).map((row) => row.map((value) => t(value, typeof value === "number" ? "count" : "text")))],
  });
  return workbook(
    [
      numbers,
      list("Agreed actions", "What we agreed to do", ["Action", "Who", "Status"], [70, 22, 16], report.agreed.map((a) => [a.text, a.owner, a.done ? "Done" : "Not done yet"]), "Nothing agreed yet"),
      list("Advice", "Advice from the board", ["Area", "Advice", "Answer", "Status"], [20, 60, 60, 16], report.advice.map((a) => [BOARD_AREAS[a.area], a.body, a.reply ?? "", { sent: "Waiting", replied: "Answered", done: "Done" }[a.status]]), "No advice yet"),
      list("Votes", "Votes", ["Question", "For", "Against", "Did not vote", "Founders decided", "Why"], [56, 10, 10, 14, 20, 50], report.votes.map((v) => [v.question, v.result.for, v.result.against, v.result.abstain, v.decision ? DECISIONS[v.decision] : "Not yet", v.note ?? ""]), "No votes yet"),
    ],
    { title: `Progress report, ${fullMonth(report.month)}`, author: AUTHOR }
  );
}
