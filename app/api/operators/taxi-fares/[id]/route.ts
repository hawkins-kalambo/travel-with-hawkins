import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { validateTransfer } from "@/lib/visitorPlaces";
import { TRANSFER_SELECT, resolveTransferVehicle } from "@/lib/operatorTransfers";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageRoutes");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { id } = await params;
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from("taxi_fares")
    .select("*")
    .eq("id", id)
    .eq("operator_id", auth.operatorId)
    .maybeSingle();

  if (lookupError) return jsonError("Unable to load taxi fare", 500);
  if (!existing) return jsonError("Taxi fare not found", 404);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const updatePayload: Record<string, unknown> = {};

  // Editing the trip itself (places, kind, sizes, text): re-validate the
  // whole trip, merging the request over what's stored.
  const TRIP_FIELDS = ["tripKind", "originCode", "originLabel", "destinationCode", "destinationLabel", "maxPassengers", "maxBags", "travelMinutes", "description"];
  if (TRIP_FIELDS.some((field) => field in body)) {
    const merged: Record<string, unknown> = {
      tripKind: existing.trip_kind ?? "city",
      originCode: existing.origin_place_code ?? undefined,
      originLabel: existing.origin_label,
      destinationCode: existing.destination_place_code ?? undefined,
      destinationLabel: existing.destination_label,
      fare: existing.fare,
      maxPassengers: existing.max_passengers,
      maxBags: existing.max_bags,
      travelMinutes: existing.travel_minutes,
      description: existing.description,
      ...body,
    };
    // A typed label replaces a catalogue place unless a new code was sent.
    if ("originLabel" in body && !("originCode" in body)) merged.originCode = undefined;
    if ("destinationLabel" in body && !("destinationCode" in body)) merged.destinationCode = undefined;
    const transfer = validateTransfer(merged);
    if (!transfer.ok) return jsonError(transfer.error, 400);
    Object.assign(updatePayload, transfer.value);
  }

  let capacityLimit: number | null = null;
  if ("vehicleId" in body) {
    const vehicle = await resolveTransferVehicle(auth.operatorId, body.vehicleId);
    if (!vehicle.ok) return jsonError(vehicle.error, vehicle.status);
    updatePayload.vehicle_id = vehicle.vehicleId;
    capacityLimit = vehicle.capacity;
  }
  const passengers = (updatePayload.max_passengers ?? existing.max_passengers) as number | null;
  if (capacityLimit && passengers && passengers > capacityLimit) return jsonError(`That vehicle only seats ${capacityLimit}`, 400);

  if (typeof body.fare === "number" && Number.isFinite(body.fare) && body.fare > 0) updatePayload.fare = Math.round(body.fare);
  if (typeof body.status === "string") {
    if (body.status !== "active" && body.status !== "inactive") return jsonError("status must be 'active' or 'inactive'", 400);
    updatePayload.status = body.status;
  }

  if (Object.keys(updatePayload).length === 0) return jsonError("No supported update fields provided", 400);

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("taxi_fares")
    .update(updatePayload)
    .eq("id", id)
    .eq("operator_id", auth.operatorId)
    .select(TRANSFER_SELECT)
    .maybeSingle();

  if (updateError?.code === "23505") return jsonError("You already have a price for this trip", 409);
  if (updateError || !updated) return jsonError("Unable to update taxi fare", 500);
  return NextResponse.json({ success: true, taxiFare: updated });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageRoutes");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { id } = await params;

  const { data: deleted, error } = await supabaseAdmin
    .from("taxi_fares")
    .delete()
    .eq("id", id)
    .eq("operator_id", auth.operatorId)
    .select("id")
    .maybeSingle();

  if (error) return jsonError("Unable to delete taxi fare", 500);
  if (!deleted) return jsonError("Taxi fare not found", 404);

  return NextResponse.json({ success: true });
}
