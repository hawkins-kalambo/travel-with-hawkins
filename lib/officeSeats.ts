// Seats a bus company sells or keeps at its own office. The rules, with no
// database; see db/migrations/2027_01_01_office_seats.sql. Tested in
// officeSeats.test.ts.

import type { BoardingPassenger } from "./tickets";

export type OfficeSeat = {
  id: string;
  seat: string | null;
  kind: "kept" | "sold";
  saleCode: string | null;
  name: string | null;
  phone: string | null;
  boardingStopId: string | null;
  getsOff: string | null;
  toPay: number;
  cashTakenAt: string | null;
  boardedAt: string | null;
};
/** People who bought together: one row in the passenger list. */
export type OfficeSale = Omit<OfficeSeat, "id" | "seat" | "kind" | "saleCode"> & { code: string; ids: string[]; seats: number; seatNumbers: string[] };

export const OFFICE_CODE = /^OF-[A-Z0-9]{8}$/;
export const isOfficeCode = (code: string) => OFFICE_CODE.test(code);

/** No 0, O, 1 or I, so a code can be read out over the phone. */
const LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export function newOfficeCode(random: (size: number) => Uint8Array): string {
  return `OF-${[...random(8)].map((byte) => LETTERS[byte % LETTERS.length]).join("")}`;
}

export const OFFICE_SEAT_COLUMNS = "id, departure_id, seat_label, kind, sale_code, passenger_name, passenger_phone, boarding_stop_id, gets_off, to_pay, cash_taken_at, boarded_at";

export function toOfficeSeat(row: Record<string, unknown>): OfficeSeat {
  const text = (value: unknown) => (typeof value === "string" && value ? value : null);
  return {
    id: String(row.id),
    seat: text(row.seat_label),
    kind: row.kind === "sold" ? "sold" : "kept",
    saleCode: text(row.sale_code),
    name: text(row.passenger_name),
    phone: text(row.passenger_phone),
    boardingStopId: text(row.boarding_stop_id),
    getsOff: text(row.gets_off),
    toPay: Number(row.to_pay) || 0,
    cashTakenAt: text(row.cash_taken_at),
    boardedAt: text(row.boarded_at),
  };
}

export function officeSales(seats: OfficeSeat[]): OfficeSale[] {
  const sales = new Map<string, OfficeSale>();
  for (const { id, seat, kind, saleCode, toPay, ...person } of seats) {
    if (kind !== "sold" || !saleCode) continue;
    const sale = sales.get(saleCode) ?? { ...person, code: saleCode, ids: [], seats: 0, seatNumbers: [], toPay: 0 };
    sale.ids.push(id);
    sale.seats += 1;
    sale.toPay += toPay;
    if (seat) sale.seatNumbers.push(seat);
    sales.set(saleCode, sale);
  }
  for (const sale of sales.values()) sale.seatNumbers.sort((a, b) => Number(a) - Number(b));
  return [...sales.values()];
}

/** The same person as the conductor's list shows them. */
export function toBoardingPassenger(sale: OfficeSale, stops: Map<string, string>): BoardingPassenger {
  return {
    bookingId: sale.code,
    ticketCode: null,
    name: sale.name ?? "Passenger",
    seats: sale.seats,
    seatNumbers: sale.seatNumbers,
    boardingStop: (sale.boardingStopId && stops.get(sale.boardingStopId)) || null,
    getsOff: sale.getsOff,
    status: "Confirmed",
    // The company sold the seat itself, so there is no booking fee to wait for.
    bookingFeeStatus: "paid",
    paymentMode: "full_upfront",
    fareStatus: sale.cashTakenAt ? "cash_collected" : sale.toPay > 0 ? "unpaid" : "paid",
    fare: sale.toPay,
    boardedAt: sale.boardedAt,
    office: true,
  };
}

export type HoldRequest = {
  departureId: string;
  kind: "kept" | "sold";
  seats: string[];
  count: number;
  name: string | null;
  phone: string | null;
  boardingStopId: string | null;
  getsOff: string | null;
  /** For each seat, in MWK. */
  toPay: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseHold(value: unknown): { ok: true; hold: HoldRequest } | { ok: false; error: string } {
  const body = (value ?? {}) as Record<string, unknown>;
  const text = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "") || null;
  const departureId = text("departureId", 40) ?? "";
  if (!UUID.test(departureId)) return { ok: false, error: "Choose a trip" };
  if (body.kind !== "kept" && body.kind !== "sold") return { ok: false, error: "Say if the seat is kept or sold" };
  const seats = Array.isArray(body.seats) ? [...new Set(body.seats.map((seat) => String(seat).trim()).filter((seat) => /^[A-Za-z0-9]{1,6}$/.test(seat)))] : [];
  const count = seats.length || Number(body.count) || 0;
  if (!Number.isInteger(count) || count < 1 || count > 80) return { ok: false, error: "Choose at least one seat" };
  const name = text("name", 80);
  if (body.kind === "sold" && !name) return { ok: false, error: "Write the passenger's name" };
  const phone = text("phone", 20);
  if (phone && !/^\+?[\d ()-]{7,20}$/.test(phone)) return { ok: false, error: "Check the phone number" };
  const stop = text("boardingStopId", 40);
  const toPay = Math.round(Number(body.toPay) || 0);
  if (toPay < 0 || toPay > 10_000_000) return { ok: false, error: "Check the price" };
  const sold = body.kind === "sold";
  return { ok: true, hold: { departureId, kind: body.kind, seats, count, name: sold ? name : null, phone: sold ? phone : null, boardingStopId: sold && stop && UUID.test(stop) ? stop : null, getsOff: sold ? text("getsOff", 80) : null, toPay: sold ? toPay : 0 } };
}

/** Why the database said no, in words for the office. */
export function holdProblem(reason: string | null | undefined, seats: string[] | null | undefined): string {
  if (reason === "seat_taken") return seats?.length === 1 ? `Seat ${seats[0]} was just taken. Choose another seat.` : `Seats ${(seats ?? []).join(", ")} were just taken. Choose other seats.`;
  if (reason === "insufficient_seats") return "There are not enough free seats on this bus.";
  if (reason === "invalid_seat_choice" || reason === "invalid_seats") return "Choose seats that are on this bus.";
  if (reason === "departure_unavailable") return "This trip is cancelled or already over.";
  if (reason === "not_found") return "We could not find this trip.";
  return "We could not hold the seat. Try again.";
}

/** The seats a bus always keeps for the office, as far as the bus still has them. */
export function defaultOfficeSeats(value: unknown, onBus: string[]): string[] {
  const has = new Set(onBus);
  return Array.isArray(value) ? [...new Set(value.map(String))].filter((seat) => has.has(seat)) : [];
}
