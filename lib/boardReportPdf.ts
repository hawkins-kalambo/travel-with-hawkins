import { jsPDF } from "jspdf";
import { BOARD_AREAS, DECISIONS, fullDay, monthName } from "@/lib/board";
import { waitText, type BoardNumbers } from "@/lib/boardNumbers";
import { fullMonth, headline, highlights, kwacha, moneyByMonth, type BoardReport } from "@/lib/boardReport";
import { COACH_PNG, COVER_JPG, INTER_BOLD, INTER_REGULAR, INTER_SEMIBOLD, LOGO_PNG, STRIP_JPG } from "@/lib/boardReportArt";

// The board's monthly report as a designed A4 PDF. Every page has the road at
// the top, and the coach moves further along it from page to page.

const W = 595.28;
const H = 841.89;
const M = 44;
const INNER = W - 2 * M;
const BOTTOM = H - 56;
const C = { navy: "#0D2655", ink: "#0B1931", mid: "#43566A", soft: "#5B6B82", line: "#DDE3EC", pale: "#EEF3FA", light: "#C3CFE1", blue: "#3A5487", orange: "#F56600", orangeText: "#B34A00", orangeSoft: "#FFF1E8", green: "#0F6B38", greenSoft: "#E6F4EC", white: "#FFFFFF" };
type Weight = "normal" | "semibold" | "bold";

class Report {
  doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  y = 0;
  private pages: string[] = [];
  private report: BoardReport;
  private total: number;

  constructor(report: BoardReport, total: number) {
    this.report = report;
    this.total = total;
    const fonts: [string, string, Weight][] = [["r.ttf", INTER_REGULAR, "normal"], ["s.ttf", INTER_SEMIBOLD, "semibold"], ["b.ttf", INTER_BOLD, "bold"]];
    for (const [file, data, weight] of fonts) {
      this.doc.addFileToVFS(file, data);
      this.doc.addFont(file, "Inter", weight);
    }
  }

  font(size: number, weight: Weight = "normal", color = C.ink) {
    this.doc.setFont("Inter", weight);
    this.doc.setFontSize(size);
    this.doc.setTextColor(color);
  }
  text(value: string, x: number, y: number, size: number, weight: Weight = "normal", color = C.ink, align: "left" | "right" | "center" = "left") {
    this.font(size, weight, color);
    this.doc.text(value, x, y, { align });
  }
  /** Wrapped text from the top edge; returns the height used. */
  block(value: string, x: number, top: number, width: number, size: number, weight: Weight = "normal", color = C.ink, leading = 1.42, most = 99): number {
    this.font(size, weight, color);
    let lines = value.split("\n").flatMap((part) => (part.trim() ? (this.doc.splitTextToSize(part, width) as string[]) : [""]));
    if (lines.length > most) lines = [...lines.slice(0, most - 1), `${lines[most - 1].replace(/.{2}$/, "")}…`];
    lines.forEach((line, i) => this.doc.text(line, x, top + size * 0.95 + i * size * leading));
    return lines.length * size * leading;
  }
  rect(x: number, y: number, w: number, h: number, color: string, radius = 0) {
    this.doc.setFillColor(color);
    if (radius) this.doc.roundedRect(x, y, w, h, radius, radius, "F");
    else this.doc.rect(x, y, w, h, "F");
  }
  rule(y: number, x = M, width = INNER) {
    this.doc.setDrawColor(C.line);
    this.doc.setLineWidth(0.75);
    this.doc.line(x, y, x + width, y);
  }
  pill(value: string, right: number, baseline: number, tone: "good" | "wait" | "plain") {
    this.font(8.5, "semibold");
    const width = this.doc.getTextWidth(value) + 14;
    const [back, front] = { good: [C.greenSoft, C.green], wait: [C.orangeSoft, C.orangeText], plain: ["#E4ECF7", C.navy] }[tone];
    this.rect(right - width, baseline - 10, width, 14.5, back, 7);
    this.text(value, right - width + 7, baseline, 8.5, "semibold", front);
    return width;
  }

  page(title: string) {
    this.doc.addPage();
    this.pages.push(title);
    const number = this.pages.length + 1;
    this.doc.addImage(STRIP_JPG, "JPEG", 0, 0, W, 85, "strip", "NONE");
    const along = M + ((number - 1) / this.total) * (W - 2 * M - 40);
    this.doc.addImage(COACH_PNG, "PNG", along - 40, 56.5, 80, 25.5, "coach", "FAST");
    this.text(title, M, 36, 22, "bold", C.white);
    if (this.report.sample) {
      this.rect(W - M - 104, 20, 104, 20, C.orange, 10);
      this.text("SAMPLE NUMBERS", W - M - 52, 33.2, 9, "bold", C.ink, "center");
    } else this.text(fullMonth(this.report.month), W - M, 35, 12, "semibold", C.white, "right");
    this.rule(H - 40);
    this.text(`Travel with Hawkins, monthly report for ${fullMonth(this.report.month)}. Private, for the Board of Advisors.`, M, H - 25, 8.5, "normal", C.soft);
    this.text(`${number} of ${this.total}`, W - M, H - 25, 8.5, "semibold", C.soft, "right");
    this.y = 116;
  }
  heading(value: string, x = M) {
    this.text(value, x, this.y + 13, 14.5, "bold", C.navy);
    this.y += 24;
  }

  /** Rows with one line of figures; the first row is the head. */
  table(head: string[], rows: { cells: string[]; strong?: boolean; tone?: string }[], widths: number[], rowHeight = 22) {
    const right = (i: number) => M + widths.slice(0, i + 1).reduce((a, b) => a + b, 0);
    head.forEach((cell, i) => (i === 0 ? this.text(cell, M, this.y + 11, 9, "semibold", C.soft) : this.text(cell, right(i), this.y + 11, 9, "semibold", C.soft, "right")));
    this.y += 18;
    this.rule(this.y);
    for (const row of rows) {
      if (row.strong) this.rect(M - 8, this.y + 0.5, INNER + 16, rowHeight, C.pale, 3);
      row.cells.forEach((cell, i) => {
        const color = i === 0 ? (row.strong ? C.navy : C.mid) : C.ink;
        const weight: Weight = row.strong ? "bold" : i === 1 ? "semibold" : "normal";
        this.text(cell, i === 0 ? M : right(i), this.y + rowHeight * 0.66, 10.5, weight, color, i === 0 ? "left" : "right");
      });
      this.y += rowHeight;
      if (!row.strong) this.rule(this.y);
    }
    this.y += 6;
  }

  /** Columns by month, with an optional lighter part on top. */
  columns(bars: { label: string; low: number; high?: number; text: string; now: boolean }[], x: number, width: number, height: number) {
    const most = Math.max(1, ...bars.map((b) => b.high ?? b.low));
    const slot = Math.min(84, width / bars.length);
    const bar = Math.min(44, slot * 0.62);
    const floor = this.y + height;
    bars.forEach((b, i) => {
      const left = x + i * slot;
      const full = b.high ?? b.low;
      const tall = (value: number) => (value / most) * (height - 20);
      if (b.high && b.high > b.low) this.rect(left, floor - tall(full), bar, tall(full) - tall(b.low) - 1.5, C.light, 2);
      if (b.low) this.rect(left, floor - tall(b.low), bar, tall(b.low), C.navy, 2);
      this.text(b.text, left + bar / 2, floor - tall(full) - 6, 10, "bold", C.ink, "center");
      if (b.high && tall(b.low) > 18) this.text(b.low.toLocaleString("en-US"), left + bar / 2, floor - tall(b.low) + 14, 9.5, "bold", C.white, "center");
      this.text(b.label, left + bar / 2, floor + 14, 9.5, b.now ? "bold" : "normal", b.now ? C.ink : C.soft, "center");
    });
    this.y = floor + 24;
  }
  key(items: [string, string][], x = M) {
    let at = x;
    for (const [color, label] of items) {
      this.rect(at, this.y, 9, 9, color, 1.5);
      this.text(label, at + 13, this.y + 8, 9.5, "normal", C.mid);
      at += 26 + this.doc.getTextWidth(label);
    }
    this.y += 22;
  }
  bar(label: string, value: string, share: number, color: string) {
    this.text(label, M, this.y + 10, 10.5, "normal", C.mid);
    this.text(value, W - M, this.y + 10, 10.5, "bold", C.ink, "right");
    this.rect(M, this.y + 16, INNER, 9, C.pale, 2);
    if (share > 0) this.rect(M, this.y + 16, Math.max(3, INNER * share), 9, color, 2);
    this.y += 34;
  }
  facts(rows: { label: string; value: string; note?: [string, "good" | "wait" | "plain"] }[], x: number, width: number) {
    let y = this.y;
    for (const row of rows) {
      this.text(row.label, x, y + 15, 10.5, "normal", C.mid);
      const used = row.note ? this.pill(row.note[0], x + width, y + 15, row.note[1]) + 6 : 0;
      this.text(row.value, x + width - used, y + 15, 10.5, "bold", C.ink, "right");
      y += 23;
      this.rule(y, x, width);
    }
    return y;
  }
}

const num = (value: number) => value.toLocaleString("en-US");
const diff = (now: number, before: number | undefined, money = false) => {
  if (before === undefined) return "first month";
  if (now === before) return "no change";
  return `${now > before ? "+" : "-"}${num(Math.abs(now - before))}${money ? "" : ""}`;
};

export function boardReportPdf(report: BoardReport): Buffer {
  const pdf = new Report(report, 5);
  const { doc } = pdf;
  doc.setProperties({ title: `Monthly report, ${fullMonth(report.month)}${report.sample ? " (sample)" : ""}`, author: "Travel with Hawkins", subject: "For the Board of Advisors" });
  const n: BoardNumbers = report.history.at(-1)!;
  const p: BoardNumbers | undefined = report.history.at(-2);
  const last = p ? monthName(p.to) : "";
  const trend = report.history.slice(-6);
  const money = moneyByMonth(report);
  const now = money.at(-1)!;
  const before = money.at(-2);

  // --- 1. Cover ---
  doc.addImage(COVER_JPG, "JPEG", 0, 0, W, H, "cover", "NONE");
  doc.addImage(LOGO_PNG, "PNG", M - 6, 40, 46, 46, "logo", "FAST");
  pdf.text("Travel with Hawkins", M + 48, 61, 14, "bold", C.white);
  pdf.text("Board of Advisors", M + 48, 78, 11, "normal", "#C3CFE1");
  pdf.text("Monthly report", M, 176, 46, "bold", C.white);
  pdf.text(fullMonth(report.month), M, 212, 25, "semibold", "#FFB873");
  pdf.rect(M, 236, 56, 4, C.orange, 2);
  pdf.block(`${headline(report)}.`, M, 262, 360, 17, "semibold", C.white, 1.4);
  if (report.sample) {
    pdf.rect(W - M - 118, 46, 118, 24, C.orange, 12);
    pdf.text("SAMPLE NUMBERS", W - M - 59, 61.5, 10, "bold", C.ink, "center");
  }
  pdf.text(`Made automatically on ${fullDay(report.madeAt)}`, M, H - 26, 9.5, "normal", "#C3CFE1");
  pdf.text("Private", W - M, H - 26, 9.5, "semibold", "#C3CFE1", "right");

  // --- 2. The month in short ---
  pdf.page(`${monthName(report.month)} in short`);
  pdf.y += pdf.block(`${headline(report)}.`, M, pdf.y, INNER, 19, "bold", C.navy, 1.25) + 8;
  pdf.columns(trend.map((m) => ({ label: monthName(m.to, "short"), low: m.bookings.paidSeats, high: m.bookings.bookedSeats, text: num(m.bookings.bookedSeats), now: m.to === n.to })), M, INNER, 138);
  pdf.key([[C.navy, "Paid seats"], [C.light, "Booked, not paid. All booked seats on top"]]);
  pdf.table(
    ["", monthName(n.to), ...(p ? [last, "Change"] : [])],
    [
      { cells: ["Seats paid", num(n.bookings.paidSeats), ...(p ? [num(p.bookings.paidSeats), diff(n.bookings.paidSeats, p.bookings.paidSeats)] : [])] },
      { cells: ["Money in", kwacha(now.totalIn), ...(before ? [kwacha(before.totalIn), diff(now.totalIn, before.totalIn, true)] : [])] },
      { cells: [report.costs.length ? "Left after all costs" : "Left after refunds and commission", kwacha(now.left), ...(before ? [kwacha(before.left), diff(now.left, before.left, true)] : [])] },
      { cells: ["Usual time to reply", waitText(n.service.replyMinutes), ...(p ? [waitText(p.service.replyMinutes), n.service.replyMinutes !== null && p.service.replyMinutes !== null ? `${diff(n.service.replyMinutes, p.service.replyMinutes)}${n.service.replyMinutes === p.service.replyMinutes ? "" : " min"}` : ""] : [])] },
      { cells: ["Incidents", num(n.companies.incidents), ...(p ? [num(p.companies.incidents), diff(n.companies.incidents, p.companies.incidents)] : [])] },
    ],
    p ? [INNER - 300, 110, 105, 85] : [INNER - 140, 140]
  );
  pdf.y += 12;
  const { well, care } = highlights(report);
  const half = (INNER - 24) / 2;
  const top = pdf.y;
  const list = (title: string, items: string[], x: number, color: string, none: string) => {
    pdf.text(title, x, top + 13, 14.5, "bold", C.navy);
    let y = top + 26;
    for (const item of items.length ? items : [none]) {
      pdf.rect(x, y + 4, 6, 6, color, 3);
      y += pdf.block(item, x + 15, y, half - 15, 10.5, "normal", C.ink, 1.4) + 5;
    }
    return y;
  };
  pdf.y = Math.max(list("What went well", well, M, C.green, "Nothing stands out this month."), list("What needs care", care, M + half + 24, C.orange, "Nothing this month.")) + 10;
  if (report.comment) {
    pdf.font(11);
    const lines = report.comment.body.split("\n").flatMap((part) => (part.trim() ? (doc.splitTextToSize(part, INNER - 36) as string[]) : [""])).length;
    const room = Math.max(2, Math.floor((BOTTOM - pdf.y - 56) / 16));
    const height = 54 + Math.min(lines, room) * 16;
    pdf.rect(M, pdf.y, INNER, height, C.navy, 10);
    pdf.text("From the founders", M + 18, pdf.y + 25, 13, "bold", C.white);
    pdf.block(report.comment.body, M + 18, pdf.y + 34, INNER - 36, 11, "normal", "#E8EEF8", 1.45, room);
    pdf.text(report.comment.author, W - M - 18, pdf.y + 24, 9.5, "normal", C.light, "right");
  }

  // --- 3. Money ---
  pdf.page("Money");
  pdf.text(kwacha(now.totalIn), M, pdf.y + 28, 34, "bold", C.navy);
  pdf.text(`came in during ${monthName(n.to)}${before ? `, ${kwacha(Math.abs(now.totalIn - before.totalIn))} ${now.totalIn >= before.totalIn ? "more" : "less"} than ${last}` : ""}`, M, pdf.y + 48, 11.5, "normal", C.mid);
  pdf.y += 66;
  pdf.columns(money.slice(-6).map((m) => ({ label: monthName(m.month, "short"), low: m.totalIn, text: num(Math.round(m.totalIn / 1000)), now: m.month === n.to })), M, INNER, 122);
  pdf.text("Thousands of MWK", M, pdf.y + 6, 9.5, "normal", C.soft);
  pdf.y += 22;
  const share = (value: number) => (now.totalIn ? `${Math.round((value / now.totalIn) * 100)}%` : "");
  pdf.table(
    ["", monthName(n.to), ...(before ? [last] : []), "Share of money in"],
    [
      { cells: ["Booking fees", kwacha(now.fees), ...(before ? [kwacha(before.fees)] : []), share(now.fees)] },
      { cells: ["Commission from car hire and airport trips", kwacha(now.service), ...(before ? [kwacha(before.service)] : []), share(now.service)] },
      { cells: ["Money in", kwacha(now.totalIn), ...(before ? [kwacha(before.totalIn)] : []), "100%"], strong: true },
      { cells: ["Refunds to travellers", kwacha(now.refunds), ...(before ? [kwacha(before.refunds)] : []), share(now.refunds)] },
      { cells: ["Commission to ambassadors", kwacha(now.commission), ...(before ? [kwacha(before.commission)] : []), share(now.commission)] },
      ...report.costs.map((cost) => ({ cells: [cost.name, kwacha(cost.byMonth[n.to] ?? 0), ...(before ? [kwacha(cost.byMonth[p!.to] ?? 0)] : []), share(cost.byMonth[n.to] ?? 0)] })),
      { cells: ["Money out", kwacha(now.totalOut), ...(before ? [kwacha(before.totalOut)] : []), share(now.totalOut)], strong: true },
      { cells: [report.costs.length ? "Left at the end of the month" : "Left after refunds and commission", kwacha(now.left), ...(before ? [kwacha(before.left)] : []), share(now.left)], strong: true },
    ],
    before ? [INNER - 305, 105, 100, 100] : [INNER - 220, 115, 105],
    23
  );
  pdf.y += 6;
  pdf.block(
    `${report.costs.length ? "" : "The team has not entered other costs for this month, so this is not the profit. "}Bus fares are not in this table: they belong to the bus companies.`,
    M, pdf.y, INNER, 9.5, "normal", C.soft
  );
  if (report.weeks.length && pdf.y + 60 + report.weeks.length * 20 < BOTTOM) {
    pdf.y += 30;
    pdf.heading("Week by week");
    pdf.table(["", "Seats booked", "Seats paid", "Booking fees"], report.weeks.map((w) => ({ cells: [w.label, num(w.bookedSeats), num(w.paidSeats), kwacha(w.received)] })), [INNER - 310, 100, 100, 110], 20);
  }

  // --- 4. Bookings and buses ---
  pdf.page("Bookings and buses");
  pdf.heading("From booking to travelling");
  const booked = Math.max(1, n.bookings.bookedSeats);
  const percent = (value: number) => `${num(value)} (${Math.round((value / booked) * 100)}%)`;
  pdf.bar("Seats booked", num(n.bookings.bookedSeats), n.bookings.bookedSeats / booked, C.light);
  pdf.bar("Seats paid", percent(n.bookings.paidSeats), n.bookings.paidSeats / booked, C.blue);
  pdf.bar("Seats travelled", percent(n.bookings.travelledSeats), n.bookings.travelledSeats / booked, C.navy);
  pdf.y += 8;
  if (n.bookings.roads.length) {
    pdf.heading("Paid seats by road");
    const most = Math.max(...n.bookings.roads.map((r) => r.seats));
    for (const road of n.bookings.roads) pdf.bar(road.road, num(road.seats), road.seats / most, C.navy);
    pdf.y += 8;
  }
  pdf.heading("Bus companies and safety");
  pdf.y = pdf.facts(
    [
      { label: "Active companies", value: num(n.companies.active) },
      { label: "Buses with valid papers", value: `${n.companies.busesWithPapers} of ${n.companies.buses}`, note: n.companies.endingSoon.length ? [`${n.companies.endingSoon.length} ending soon`, "wait"] : undefined },
      { label: "Incidents", value: num(n.companies.incidents), note: n.companies.incidentsOpen ? [`${n.companies.incidentsOpen} open`, "wait"] : n.companies.incidents ? ["All closed", "good"] : undefined },
      { label: "Traveller rating", value: n.companies.rating === null ? "No ratings yet" : `${n.companies.rating} out of 5, from ${n.companies.ratings}` },
    ],
    M, INNER
  );

  // --- 5. People and progress ---
  pdf.page("People and progress");
  const start = pdf.y;
  pdf.heading("Customer service");
  const left = pdf.facts([{ label: "Usual time to reply", value: waitText(n.service.replyMinutes) }, { label: "Complaints solved", value: num(n.service.ticketsSolved) }, { label: "Complaints open", value: num(n.service.ticketsOpen) }, { label: "Taxi, car and tour requests", value: num(n.service.requests) }], M, half);
  pdf.y = start;
  pdf.heading("Ambassadors", M + half + 24);
  const right = pdf.facts([{ label: "Active ambassadors", value: num(n.ambassadors.active) }, { label: "Paid seats they brought", value: num(n.ambassadors.paidSeats) }, { label: "First-time travellers", value: num(n.ambassadors.firstTimers) }], M + half + 24, half);
  pdf.y = Math.max(left, right) + 26;

  if (report.plan && report.plan.steps.length > 1) {
    pdf.heading("Where our plan is");
    const { steps, at } = report.plan;
    const slot = INNER / steps.length;
    const line = pdf.y + 14;
    pdf.rect(M + slot / 2, line - 1.5, INNER - slot, 3, C.light);
    pdf.rect(M + slot / 2, line - 1.5, slot * (at - 1), 3, C.orange);
    steps.forEach((step, i) => {
      const x = M + slot * (i + 0.5);
      doc.setFillColor(i < at - 1 ? C.orange : C.white);
      doc.setDrawColor(i < at ? C.orange : "#8DA2C2");
      doc.setLineWidth(2.5);
      doc.circle(x, line, 6.5, "FD");
      pdf.text(step, x, line + 23, 10, i === at - 1 ? "bold" : "normal", i === at - 1 ? C.ink : C.mid, "center");
    });
    pdf.y += 58;
  }
  const items = (title: string, rows: { text: string; note: string; status: [string, "good" | "wait" | "plain"] }[]) => {
    if (!rows.length || pdf.y > BOTTOM - 60) return;
    pdf.heading(title);
    let shown = 0;
    for (const row of rows) {
      pdf.font(8.5, "semibold");
      const room = INNER - doc.getTextWidth(row.status[0]) - 34;
      pdf.font(10.5, "semibold");
      const height = 14 + Math.min(2, (doc.splitTextToSize(row.text, room) as string[]).length) * 14.5 + (row.note ? 13 : 0);
      if (pdf.y + height > BOTTOM) break;
      pdf.pill(row.status[0], W - M, pdf.y + 14, row.status[1]);
      const used = pdf.block(row.text, M, pdf.y + 4, room, 10.5, "semibold", C.ink, 1.38, 2);
      if (row.note) pdf.block(row.note, M, pdf.y + 5 + used, room, 9.5, "normal", C.mid, 1.35, 1);
      pdf.y += height;
      pdf.rule(pdf.y);
      shown++;
    }
    if (shown < rows.length) pdf.text(`${rows.length - shown} more in the progress report (Excel)`, M, pdf.y + 13, 9.5, "normal", C.soft);
    pdf.y += 20;
  };
  items("What we agreed to do", report.agreed.map((a) => ({ text: a.text, note: a.owner, status: a.done ? ["Done", "good"] : ["Not done yet", "wait"] })));
  items("Advice from the board", report.advice.map((a) => ({ text: a.body, note: a.reply ? `Answer: ${a.reply}` : BOARD_AREAS[a.area], status: a.status === "done" ? ["Done", "good"] : a.status === "replied" ? ["Answered", "plain"] : ["Waiting", "wait"] })));
  items("Votes", report.votes.map((v) => ({ text: v.question, note: `${v.result.for} for, ${v.result.against} against${v.note ? `. ${v.note}` : ""}`, status: v.decision ? [DECISIONS[v.decision], v.decision === "yes" ? "good" : "plain"] : ["Founders to decide", "wait"] })));

  return Buffer.from(doc.output("arraybuffer"));
}
