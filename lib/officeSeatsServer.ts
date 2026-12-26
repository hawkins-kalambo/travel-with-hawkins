import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError } from "@/lib/logger";
import { defaultOfficeSeats, OFFICE_SEAT_COLUMNS, toOfficeSeat, type OfficeSeat } from "@/lib/officeSeats";
import { asSeatLayout, seatLabels } from "@/lib/seatLayout";

export type OfficeCount = { sold: number; kept: number };
export const NO_OFFICE_SEATS: OfficeCount = { sold: 0, kept: 0 };

/**
 * How many seats each trip holds for the office. For showing seats left; the
 * database checks again when someone books, so a failed look-up shows too
 * many seats for a moment but never sells one twice.
 */
export async function countOfficeSeats(departureIds: string[]): Promise<Map<string, OfficeCount>> {
  const counts = new Map<string, OfficeCount>();
  if (!departureIds.length) return counts;
  const { data, error } = await supabaseAdmin.from("office_seats").select("departure_id, kind").in("departure_id", departureIds);
  if (error) {
    logError("Office seats could not be counted", { error: error.message });
    return counts;
  }
  for (const row of data ?? []) {
    const id = String(row.departure_id);
    const now = counts.get(id) ?? { sold: 0, kept: 0 };
    now[row.kind === "sold" ? "sold" : "kept"] += 1;
    counts.set(id, now);
  }
  return counts;
}

export async function officeSeatTotal(departureId: string): Promise<number> {
  const { sold, kept } = (await countOfficeSeats([departureId])).get(departureId) ?? NO_OFFICE_SEATS;
  return sold + kept;
}

/** Every office seat on one trip, with who has it. Null when it can't be loaded. */
export async function loadOfficeSeats(departureId: string): Promise<OfficeSeat[] | null> {
  const { data, error } = await supabaseAdmin.from("office_seats").select(OFFICE_SEAT_COLUMNS).eq("departure_id", departureId).order("created_at", { ascending: true });
  if (error) {
    logError("Office seats could not be loaded", { departureId, error: error.message });
    return null;
  }
  return ((data ?? []) as Record<string, unknown>[]).map(toOfficeSeat);
}

/**
 * New trips start with the seats this bus always keeps for the office. False
 * when that failed: the caller then takes the trips back, because selling
 * those seats online is what the company asked us never to do.
 */
export async function keepDefaultSeats(input: { departureIds: string[]; vehicle: { seat_layout?: unknown; office_seats?: unknown }; operatorId: string; userId: string }): Promise<boolean> {
  const seats = defaultOfficeSeats(input.vehicle.office_seats, seatLabels(asSeatLayout(input.vehicle.seat_layout)));
  if (!seats.length || !input.departureIds.length) return true;
  const { error } = await supabaseAdmin
    .from("office_seats")
    .insert(input.departureIds.flatMap((departure_id) => seats.map((seat_label) => ({ departure_id, operator_id: input.operatorId, seat_label, kind: "kept", created_by: input.userId }))));
  if (error) logError("Office seats could not be kept on new trips", { operatorId: input.operatorId, error: error.message });
  return !error;
}
