import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const TRANSFER_SELECT =
  "id, origin_label, destination_label, fare, status, created_at, trip_kind, origin_place_code, destination_place_code, vehicle_id, max_passengers, max_bags, travel_minutes, description";

// The vehicle must be the operator's own and verified (active); it gives the
// traveller photos and a seat count, and caps max_passengers.
export async function resolveTransferVehicle(
  operatorId: string,
  rawVehicleId: unknown
): Promise<{ ok: true; vehicleId: string | null; capacity: number | null } | { ok: false; error: string; status: number }> {
  const vehicleId = typeof rawVehicleId === "string" ? rawVehicleId.trim() : "";
  if (!vehicleId) return { ok: true, vehicleId: null, capacity: null };
  const { data, error } = await supabaseAdmin
    .from("vehicles")
    .select("id, status, capacity")
    .eq("id", vehicleId)
    .eq("operator_id", operatorId)
    .maybeSingle();
  if (error) return { ok: false, error: "Unable to check the vehicle", status: 500 };
  if (!data) return { ok: false, error: "Vehicle not found", status: 404 };
  if (data.status !== "active") return { ok: false, error: "Only a verified (active) vehicle can be used", status: 409 };
  const capacity = Number(data.capacity);
  return { ok: true, vehicleId: String(data.id), capacity: Number.isInteger(capacity) && capacity > 0 ? capacity : null };
}
