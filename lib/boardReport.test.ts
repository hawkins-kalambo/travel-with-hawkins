import assert from "node:assert/strict";
import test from "node:test";
import { inflateRawSync } from "node:zlib";
import { sampleBoardReport as sample } from "../test/support/sampleBoardReport.ts";
import { headline, highlights, moneyByMonth } from "./boardReport.ts";
import { financialReport, progressReport } from "./boardReportExcel.ts";
import { boardReportPdf } from "./boardReportPdf.ts";
import { seatsOnRoads } from "./malawiMap.ts";
import { workbook } from "./xlsx.ts";

/** The files inside an .xlsx, by name. */
function unzip(file: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  for (let at = 0; file.readUInt32LE(at) === 0x04034b50; ) {
    const [size, nameLength] = [file.readUInt32LE(at + 18), file.readUInt16LE(at + 26)];
    const start = at + 30 + nameLength;
    out[file.toString("utf8", at + 30, start)] = inflateRawSync(file.subarray(start, start + size)).toString("utf8");
    at = start + size;
  }
  return out;
}

test("money in, money out and what is left", () => {
  const march = moneyByMonth(sample).at(-1)!;
  assert.deepEqual([march.totalIn, march.totalOut, march.left], [527000, 257000, 270000]);
  assert.equal(sample.weeks.reduce((sum, w) => sum + w.received, 0), march.fees);
});

test("the headline fits the month", () => {
  assert.equal(headline(sample), "97 seats paid, our best month so far");
  assert.equal(headline({ ...sample, month: "2027-01", history: sample.history.slice(0, 1) }), "34 seats paid in our first month");
  const [a, b, c] = sample.history;
  assert.equal(headline({ ...sample, history: [a, c, { ...b, to: "2027-03" }] }), "66 seats paid, 31 fewer than February");
});

test("a bad month is said plainly", () => {
  const [a, , c] = sample.history;
  const { well, care } = highlights({ ...sample, history: [c, { ...a, to: "2027-03" }] });
  assert.ok(care.some((line) => line.startsWith("33% of booked seats were paid, down from 70%")));
  assert.ok(care.some((line) => line.startsWith("Booking fees fell by MWK 315,000")));
  assert.ok(!well.some((line) => /grew|up from/.test(line)));
});

test("the PDF has five pages, and says when the numbers are made up", () => {
  const pdf = boardReportPdf(sample).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-"));
  assert.equal(pdf.match(/\/Type \/Page\b(?!s)/g)?.length, 5);
  assert.match(pdf, /Monthly report, March 2027 \\\(sample\\\)/);
});

test("a first month with nothing in it still makes all three files", () => {
  const [first] = sample.history;
  const empty = { ...sample, month: "2027-01", sample: false, history: [{ ...first, bookings: { bookedSeats: 0, paidSeats: 0, travelledSeats: 0, roads: [] }, money: { received: 0, refunds: 0, commission: 0, left: 0 } }], weeks: [], costs: [], serviceCommission: {}, comment: null, plan: null, agreed: [], advice: [], votes: [] };
  assert.ok(boardReportPdf(empty).length > 1000);
  assert.ok(financialReport(empty).length > 1000);
  assert.ok(progressReport(empty).length > 1000);
});

test("the cover draws campus trips on the road to Mzuzu, and adds up shared roads", () => {
  const { pieces, ends } = seatsOnRoads([{ from: "Mzuzu City", to: "Lilongwe", seats: 40 }, { from: "Kasungu", to: "Mzuzu City", seats: 8 }, { from: "Mzuzu City", to: "Nowhere", seats: 5 }]);
  assert.deepEqual([...new Set(pieces.map((p) => p.seats))].sort((a, b) => a - b), [40, 48]);
  assert.deepEqual(ends.map((e) => e.name).sort(), ["Kasungu", "Lilongwe", "Mzuzu City"]);
  const last = sample.history.at(-1)!;
  const roads = (names: string[]) => ({ ...sample, history: [{ ...last, bookings: { ...last.bookings, roads: names.map((road) => ({ road, seats: 9 })) } }] });
  // "MZUNI" is how the report writes Mzuzu University.
  assert.ok(boardReportPdf(roads(["Lilongwe and MZUNI"])).length > boardReportPdf(roads([])).length + 300);
  for (const style of ["map", "ticket"] as const) assert.ok(boardReportPdf(roads([]), style).length > 1000);
});

test("Excel totals are formulas that also carry their answer", () => {
  const files = unzip(financialReport(sample));
  const sheet = files["xl/worksheets/sheet1.xml"];
  assert.match(sheet, /<f>SUM\(D7:D8\)<\/f><v>527000<\/v>/);
  assert.match(sheet, /<f>D9-D16<\/f><v>270000<\/v>/);
  assert.match(files["xl/worksheets/sheet3.xml"], /Bus fares/);
});

test("words can never run as a formula, and odd characters don't break the file", () => {
  const sheet = unzip(workbook([{ name: "A", widths: [10], rows: [[{ value: '=HYPERLINK("http://x")' }, { value: "Tom & <Jerry>\u0001" }]] }], { title: "t", author: "a" }))["xl/worksheets/sheet1.xml"];
  assert.doesNotMatch(sheet, /<f>/);
  assert.match(sheet, /Tom &amp; &lt;Jerry&gt;</);
});
