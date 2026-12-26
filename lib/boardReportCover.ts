import { fullDay, monthName } from "@/lib/board";
import { headline, kwacha, moneyByMonth, travelledRoads, type BoardReport } from "@/lib/boardReport";
import { LOGO_PNG } from "@/lib/boardReportArt";
import { C, type Report } from "@/lib/boardReportPdf";
import { ALL_ROADS, LAKE_OUTLINE, LAND_AND_LAKE_OUTLINE, MALAWI_OUTLINE, placeOnMap, seatsOnRoads } from "@/lib/malawiMap";

// The first page of the monthly report: Malawi, with the roads people
// travelled this month drawn from the bookings.

// The towns named on the cover map, from north to south, and the side their
// name is written on (and how much lower) so that none covers another or a road.
const TOWNS: [name: string, side: "left" | "right", lower?: number][] = [
  ["Chitipa", "right"], ["Karonga", "right"], ["Rumphi", "left"], ["Mzuzu City", "right"], ["Nkhata Bay", "right"], ["Mzimba", "left"], ["Kasungu", "right", 8], ["Dwangwa", "right"], ["Nkhotakota", "right"], ["Ntchisi", "right"],
  ["Mchinji", "left"], ["Lilongwe", "right"], ["Salima", "right"], ["Dedza", "left"], ["Monkey Bay", "right"], ["Mangochi", "right"], ["Ntcheu", "left"], ["Balaka", "right", -5], ["Mwanza", "left"], ["Zomba", "right"], ["Blantyre", "right"],
  ["Mulanje", "right", 10], ["Chikwawa", "left"], ["Nsanje", "left"],
];

const W = 595.28;
const H = 841.89;
const M = 44;

type Step = { op: string; c: number[] };
/** Turns "M1 2L3 4C..." into the steps jsPDF draws, moved and sized. */
function steps(d: string, x: number, y: number, size: number, close = false): Step[] {
  const out: Step[] = [];
  const at = (numbers: number[]) => numbers.map((n, i) => (i % 2 ? y : x) + n * size);
  for (const [, letter, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const numbers = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (letter === "Z") out.push({ op: "h", c: [] });
    else if (letter === "C") for (let i = 0; i < numbers.length; i += 6) out.push({ op: "c", c: at(numbers.slice(i, i + 6)) });
    else {
      if (letter === "M" && close && out.length && out.at(-1)!.op !== "h") out.push({ op: "h", c: [] });
      for (let i = 0; i < numbers.length; i += 2) out.push({ op: letter === "M" && i === 0 ? "m" : "l", c: at(numbers.slice(i, i + 2)) });
    }
  }
  if (close && out.at(-1)?.op !== "h") out.push({ op: "h", c: [] });
  return out;
}

function sampleTag(pdf: Report, report: BoardReport, right: number, top: number) {
  const label = report.sample ? "SAMPLE NUMBERS" : report.draft ? "NOT SENT YET" : null;
  if (!label) return;
  pdf.rect(right - 104, top, 104, 20, C.orange, 10);
  pdf.text(label, right - 52, top + 13.2, 9, "bold", C.ink, "center");
}

export function drawCover(pdf: Report, report: BoardReport) {
  const { doc } = pdf;
  const n = report.history.at(-1)!;
  const money = moneyByMonth(report).at(-1)!;
  pdf.rect(0, 0, W + 1, H + 1, "#0B1931");

  // --- The country ---
  const size = 1.095;
  const x = 252;
  const y = 30;
  const fill = (d: string, color: string, dx = 0, dy = 0) => {
    doc.setFillColor(color);
    doc.path(steps(d, x + dx, y + dy, size, true)).fill();
  };
  fill(LAND_AND_LAKE_OUTLINE, "#050C1A", 7, 9);
  fill(LAND_AND_LAKE_OUTLINE, "#1B3F7C");
  fill(MALAWI_OUTLINE, "#1B3F7C");
  fill(LAKE_OUTLINE, "#4C8AC2");
  doc.setLineCap("round");
  doc.setLineJoin("round");
  doc.setDrawColor("#86A6D8");
  doc.setLineWidth(1.7);
  doc.path(steps(ALL_ROADS, x, y, size)).stroke();

  pdf.font(11, "semibold", "#DCEBFA");
  doc.text("Lake Malawi", x + 159 * size, y + 84 * size, { angle: -80 });

  // --- The roads people travelled: the more seats, the thicker ---
  const { pieces, ends } = seatsOnRoads(travelledRoads(n));
  const most = Math.max(1, ...pieces.map((p) => p.seats));
  // Kept slim: the busiest road is about twice as wide as the quietest.
  const wide = (seats: number) => 2.4 + (seats / most) * 2.8;
  for (const [color, extra] of [["#0B1931", 2.4], [C.orange, 0]] as const) {
    doc.setDrawColor(color);
    for (const piece of [...pieces].sort((a, b) => a.seats - b.seats)) {
      const [a, b, c, d] = piece.curve.map(([px, py]) => [x + px * size, y + py * size]);
      doc.setLineWidth(wide(piece.seats) + extra);
      doc.path([{ op: "m", c: a }, { op: "c", c: [...b, ...c, ...d] }]).stroke();
    }
  }
  // Every main town; the ones people travelled to and from stand out.
  const busy = new Set(ends.map((end) => end.name));
  const named: typeof TOWNS = [...TOWNS, ...[...busy].filter((name) => !TOWNS.some(([town]) => town === name)).map((name): (typeof TOWNS)[number] => [name, "right"])];
  for (const [name, side, lower = 0] of named) {
    const [tx, ty] = placeOnMap(name);
    const [px, py] = [x + tx * size, y + ty * size];
    const on = busy.has(name);
    doc.setFillColor(C.white);
    doc.setDrawColor("#0B1931");
    doc.setLineWidth(on ? 2 : 1);
    doc.circle(px, py, on ? 5.4 : 2.7, "FD");
    const away = on ? 13 : 4.8;
    pdf.text(name.replace(/ City$/, ""), side === "right" ? px + away : px - away, py + (on ? 4 : 3) + lower, on ? 12 : 8.5, on ? "bold" : "semibold", on ? C.white : "#DCE7F7", side === "right" ? "left" : "right");
  }

  // --- The words ---
  doc.addImage(LOGO_PNG, "PNG", M - 7, 40, 44, 44, "logo", "FAST");
  pdf.text("Travel with Hawkins", M + 44, 60, 13.5, "bold", C.white);
  pdf.text("Board of Advisors", M + 44, 76, 11, "normal", "#C3CFE1");
  pdf.text("Monthly report", M, 168, 17, "semibold", "#FFB873");
  const name = monthName(report.month);
  pdf.font(66, "bold");
  // September is wide: shrink the month until it stays clear of the map.
  const big = Math.min(66, (66 * 236) / doc.getTextWidth(name));
  pdf.text(name, M - 3, 178 + big * 0.86, big, "bold", C.white);
  pdf.text(report.month.slice(0, 4), M - 1, 178 + big * 0.86 + 50, 46, "bold", "#6F8BC0");
  let at = 178 + big * 0.86 + 76;
  pdf.rect(M, at, 52, 4, C.orange, 2);
  at += 22;
  at += pdf.block(`${headline(report)}.`, M, at, 200, 16.5, "semibold", C.white, 1.36);

  const facts: [string, string][] = [
    [kwacha(money.totalIn), "came in"],
    [n.bookings.travelledSeats.toLocaleString("en-US"), n.bookings.travelledSeats === 1 ? "seat travelled" : "seats travelled"],
    [String(n.companies.incidents), n.companies.incidents === 1 ? "incident on the road" : "incidents on the road"],
  ];
  at = 520;
  for (const [value, label] of facts) {
    pdf.text(value, M, at, 23, "bold", C.white);
    pdf.text(label, M, at + 17, 11.5, "normal", "#C3CFE1");
    at += 58;
  }
  if (pieces.length) {
    const line = 730;
    // One road that slowly gets wider.
    const [a, b, thin, thick] = [M + 2, M + 84, 1.2, 2.6];
    doc.setFillColor(C.orange);
    doc.path([{ op: "m", c: [a, line - thin] }, { op: "l", c: [b, line - thick] }, { op: "l", c: [b, line + thick] }, { op: "l", c: [a, line + thin] }, { op: "h", c: [] }]).fill();
    doc.circle(a, line, thin, "F");
    doc.circle(b, line, thick, "F");
    pdf.text("The thicker the road, the more seats", M + 104, line + 4, 10.5, "normal", "#C3CFE1");
    pdf.text("were paid on it", M + 104, line + 18, 10.5, "normal", "#C3CFE1");
  }
  doc.setLineCap("butt");
  pdf.text(`Made automatically on ${fullDay(report.madeAt)}`, M, H - 28, 9.5, "normal", "#9FB0CC");
  pdf.text("Private", M, H - 42, 9.5, "bold", C.white);
  sampleTag(pdf, report, W - 26, 26);
}
