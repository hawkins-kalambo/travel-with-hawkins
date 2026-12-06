import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { validateTransfer } from "@/lib/visitorPlaces";
import { TRANSFER_SELECT, resolveTransferVehicle } from "@/lib/operatorTransfers";

// Partner transfers: priced point-to-point trips — local taxi legs, airport
// pickups/drop-offs and trips to tourist places (taxi_fares.trip_kind,
// 2026_12_08_visitor_transfers.sql). Gated on the operator's approved
// 'taxi' service, as before.

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const [faresRes, vehiclesRes] = await Promise.all([
    supabaseAdmin.from("taxi_fares").select(TRANSFER_SELECT).eq("operator_id", auth.operatorId).order("origin_label", { ascending: true }),
    supabaseAdmin
      .from("vehicles")
      .select("id, registration_number, display_name, make, model, capacity, status, service_type")
      .eq("operator_id", auth.operatorId)
      .eq("status", "active")
      .order("registration_number", { ascending: true }),
  ]);

  if (faresRes.error) return jsonError("Unable to load taxi fares", 500);
  return NextResponse.json({
    success: true,
    taxiFares: faresRes.data ?? [],
    // Verified vehicles a transfer can use (any service type — a minibus
    // registered for intercity can also do airport runs).
    vehicles: (vehiclesRes.data ?? []).map((vehicle) => ({
      id: vehicle.id,
      registrationNumber: vehicle.registration_number,
      name: vehicle.display_name || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || vehicle.registration_number,
      capacity: vehicle.capacity,
    })),
  });
}

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageRoutes");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { data: approval, error: approvalError } = await supabaseAdmin
    .from("service_approvals")
    .select("status")
    .eq("operator_id", auth.operatorId)
    .eq("service_type", "taxi")
    .maybeSingle();

  if (approvalError) return jsonError("Unable to verify taxi service approval", 500);
  if (approval?.status !== "approved") return jsonError("Your taxi & transfer service must be approved before you can add trips", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const transfer = validateTransfer(body);
  if (!transfer.ok) return jsonError(transfer.error, 400);

  const vehicle = await resolveTransferVehicle(auth.operatorId, body.vehicleId);
  if (!vehicle.ok) return jsonError(vehicle.error, vehicle.status);
  if (vehicle.capacity && transfer.value.max_passengers && transfer.value.max_passengers > vehicle.capacity) {
    return jsonError(`That vehicle only seats ${vehicle.capacity}`, 400);
  }

  const { data, error } = await supabaseAdmin
    .from("taxi_fares")
    .insert({ operator_id: auth.operatorId, ...transfer.value, vehicle_id: vehicle.vehicleId })
    .select(TRANSFER_SELECT)
    .single();

  if (error) {
    if (error.code === "23505") return jsonError("You already have a price for this trip", 409);
    return jsonError("Unable to create taxi fare", 500);
  }

  return NextResponse.json({ success: true, taxiFare: data });
}
