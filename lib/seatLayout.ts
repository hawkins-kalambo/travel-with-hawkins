// Bus seat layouts: how the seats in a bus are arranged, so travellers can
// pick their seat. Pure (no database, no network); tested in
// seatLayout.test.ts.
//
// A layout is a grid seen from above with the front of the bus at the top.
// Each cell is a seat (its number as a string), a gap (null: aisle, door,
// luggage space) or the driver ("driver"). Seats are always numbered 1, 2, 3…
// front to back, left to right, so the numbers match the order a conductor
// counts them. The database reads the same shape (seat_layout_labels()).

export const DRIVER = "driver";
export type SeatCell = string | null;
export type SeatLayout = { version: 1; rows: SeatCell[][] };

export const MAX_LAYOUT_ROWS = 24;
export const MAX_LAYOUT_COLUMNS = 6;
export const MAX_LAYOUT_SEATS = 90;

type Kind = "seat" | "gap" | "driver";

const isSeat = (cell: SeatCell) => typeof cell === "string" && cell !== DRIVER;

/** Numbers every seat 1..n, front to back and left to right. */
export function numberSeats(rows: Kind[][]): SeatLayout {
  let next = 1;
  return {
    version: 1,
    rows: rows.map((row) => row.map((kind) => (kind === "seat" ? String(next++) : kind === "driver" ? DRIVER : null))),
  };
}

export function kindsOf(layout: SeatLayout): Kind[][] {
  return layout.rows.map((row) => row.map((cell) => (cell === DRIVER ? "driver" : isSeat(cell) ? "seat" : "gap")));
}

/** Seat numbers in order. */
export function seatLabels(layout: SeatLayout | null | undefined): string[] {
  if (!layout) return [];
  return layout.rows.flatMap((row) => row.filter(isSeat) as string[]);
}

export const seatCount = (layout: SeatLayout | null | undefined) => seatLabels(layout).length;

/**
 * Checks a layout sent from the browser and renumbers it. Only the shape is
 * trusted (which cells are seats); the numbers are always reassigned here.
 */
export function parseSeatLayout(value: unknown): { ok: true; layout: SeatLayout } | { ok: false; error: string } {
  const rows = (value as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "The layout has no rows" };
  if (rows.length > MAX_LAYOUT_ROWS) return { ok: false, error: `A bus can have at most ${MAX_LAYOUT_ROWS} rows` };
  const width = Array.isArray(rows[0]) ? rows[0].length : 0;
  if (width < 2 || width > MAX_LAYOUT_COLUMNS) return { ok: false, error: `Each row needs 2 to ${MAX_LAYOUT_COLUMNS} places` };

  let drivers = 0;
  const kinds: Kind[][] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== width) return { ok: false, error: "Every row must be the same width" };
    kinds.push(
      row.map((cell) => {
        if (cell === DRIVER) {
          drivers += 1;
          return "driver";
        }
        return typeof cell === "string" && cell.trim() ? "seat" : "gap";
      })
    );
  }
  if (drivers > 1) return { ok: false, error: "A bus has one driver's seat" };
  const layout = numberSeats(kinds);
  const seats = seatCount(layout);
  if (seats === 0) return { ok: false, error: "Add at least one seat" };
  if (seats > MAX_LAYOUT_SEATS) return { ok: false, error: `A bus can have at most ${MAX_LAYOUT_SEATS} seats` };
  return { ok: true, layout };
}

/** Where each seat number sits, as "row:column". */
function positions(layout: SeatLayout): Map<string, string> {
  const map = new Map<string, string>();
  layout.rows.forEach((row, r) => row.forEach((cell, c) => { if (isSeat(cell)) map.set(cell as string, `${r}:${c}`); }));
  return map;
}

/**
 * Seat numbers already sold on upcoming trips that a new layout would move or
 * remove. The layout can only change when this is empty, so nobody's seat
 * number ends up pointing at a different seat.
 */
export function movedReservedSeats(before: SeatLayout | null, after: SeatLayout, reserved: Iterable<string>): string[] {
  const old = before ? positions(before) : new Map<string, string>();
  const now = positions(after);
  const moved = new Set<string>();
  for (const label of reserved) {
    const was = old.get(label);
    if (!was || now.get(label) !== was) moved.add(label);
  }
  return [...moved].sort((a, b) => Number(a) - Number(b));
}

// ---- Starting shapes ---------------------------------------------------------
// Malawi drives on the left, so the driver sits on the right and the door is
// on the left. These are starting points: the operator taps seats on or off
// to match the real bus.

export type TemplateId = "minibus" | "coaster" | "coach-2-2" | "coach-2-3";

export const TEMPLATES: { id: TemplateId; label: string; hint: string; defaultRows?: number }[] = [
  { id: "minibus", label: "Minibus", hint: "15 seats, like a Toyota Hiace" },
  { id: "coaster", label: "Coaster", hint: "About 29 seats, 2 + 2" },
  { id: "coach-2-2", label: "Coach 2 + 2", hint: "Two seats each side of the aisle", defaultRows: 15 },
  { id: "coach-2-3", label: "Coach 2 + 3", hint: "Two seats on the left, three on the right", defaultRows: 12 },
];

export function buildTemplate(id: TemplateId, options: { rows?: number; backRow?: boolean } = {}): SeatLayout {
  const S = "seat" as const;
  const G = "gap" as const;
  const D = "driver" as const;
  if (id === "minibus") {
    // Two passengers beside the driver, three rows of three with the gangway
    // by the sliding door, and four across the back.
    return numberSeats([[S, S, G, D], [G, S, S, S], [G, S, S, S], [G, S, S, S], [S, S, S, S]]);
  }
  if (id === "coaster") {
    return numberSeats([[G, G, G, G, D], ...Array.from({ length: 6 }, () => [S, S, G, S, S]), [S, S, S, S, S]]);
  }
  const twoThree = id === "coach-2-3";
  const width = twoThree ? 6 : 5;
  const rowCount = clampRows(options.rows ?? (twoThree ? 12 : 15));
  const row: Kind[] = twoThree ? [S, S, G, S, S, S] : [S, S, G, S, S];
  const front: Kind[] = Array.from({ length: width }, (_, i) => (i === width - 1 ? D : G));
  const body = Array.from({ length: rowCount }, () => [...row]);
  // A full back row puts a seat in the aisle too.
  if (options.backRow) body[body.length - 1] = Array.from({ length: width }, () => S);
  return numberSeats([front, ...body]);
}

const clampRows = (n: number) => Math.max(1, Math.min(MAX_LAYOUT_ROWS - 1, Math.round(n) || 1));

// ---- Editing -----------------------------------------------------------------

/** Turns a seat into a gap or a gap into a seat. The driver stays put. */
export function toggleCell(layout: SeatLayout, row: number, column: number): SeatLayout {
  const kinds = kindsOf(layout);
  const kind = kinds[row]?.[column];
  if (!kind || kind === "driver") return layout;
  kinds[row][column] = kind === "seat" ? "gap" : "seat";
  return numberSeats(kinds);
}

/** Adds a row at the back, shaped like the row in front of it but with the aisle left clear. */
export function addRow(layout: SeatLayout): SeatLayout {
  const kinds = kindsOf(layout);
  if (kinds.length >= MAX_LAYOUT_ROWS) return layout;
  const width = kinds[0].length;
  const template = [...kinds].reverse().find((row) => row.includes("gap") && row.includes("seat") && !row.includes("driver"));
  const next: Kind[] = template ? [...template] : Array.from({ length: width }, () => "seat" as Kind);
  // A new back row goes in front of a full back row, so the back stays at the back.
  const last = kinds[kinds.length - 1];
  const fullBack = kinds.length > 1 && last.every((k) => k === "seat");
  if (fullBack) kinds.splice(kinds.length - 1, 0, next);
  else kinds.push(next);
  return numberSeats(kinds);
}

export function removeLastRow(layout: SeatLayout): SeatLayout {
  const kinds = kindsOf(layout);
  if (kinds.length <= 2) return layout;
  kinds.pop();
  return numberSeats(kinds);
}

/** The first free seats, in order, for bookings that didn't choose. */
export function firstFreeSeats(layout: SeatLayout, taken: Iterable<string>, count: number): string[] {
  const busy = new Set(taken);
  return seatLabels(layout).filter((label) => !busy.has(label)).slice(0, count);
}

/** A traveller taps a seat: adds or removes it; past the number of passengers, the oldest choice gives way. */
export function nextSeatChoice(selected: string[], label: string, seats: number): string[] {
  if (selected.includes(label)) return selected.filter((s) => s !== label);
  const next = [...selected, label];
  return next.length > seats ? next.slice(next.length - seats) : next;
}

/** Checks the seats a traveller chose against the layout and the seats already taken. */
export function checkChosenSeats(
  layout: SeatLayout,
  chosen: unknown,
  taken: Iterable<string>,
  seatsWanted: number
): { ok: true; seats: string[] } | { ok: false; error: string } {
  if (!Array.isArray(chosen)) return { ok: false, error: "Choose your seats" };
  const seats = chosen.map((s) => String(s).trim()).filter(Boolean);
  if (new Set(seats).size !== seats.length) return { ok: false, error: "The same seat is chosen twice" };
  if (seats.length !== seatsWanted) return { ok: false, error: `Choose ${seatsWanted} seat${seatsWanted === 1 ? "" : "s"}` };
  const labels = new Set(seatLabels(layout));
  const unknown = seats.find((s) => !labels.has(s));
  if (unknown) return { ok: false, error: `Seat ${unknown} isn't on this bus` };
  const busy = new Set(taken);
  const gone = seats.filter((s) => busy.has(s));
  if (gone.length) return { ok: false, error: `Seat ${gone.join(", ")} was just taken. Please choose another.` };
  return { ok: true, seats };
}

export function asSeatLayout(value: unknown): SeatLayout | null {
  const parsed = parseSeatLayout(value);
  return parsed.ok ? parsed.layout : null;
}
