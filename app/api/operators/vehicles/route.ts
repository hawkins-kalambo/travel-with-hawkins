import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { defaultOfficeSeats } from "@/lib/officeSeats";
import { asSeatLayout, seatLabels } from "@/lib/seatLayout";
import { parseVehicleFeatures } from "@/lib/vehicleFeatures";
import { signOperatorImages } from "@/lib/operatorMedia";

const SERVICE_TYPES = ["intercity", "taxi", "car_hire"] as const;

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { data, error } = await supabaseAdmin
    .from("vehicles")
    .select("id, service_type, registration_number, make, model, capacity, status, display_name, features, created_at, seat_layout, office_seats")
    .eq("operator_id", auth.operatorId)
    .order("created_at", { ascending: false });

  if (error) return jsonError("Unable to load vehicles", 500);

  // Every photo of the operator's own vehicles, with its review status and
  // a short-lived link to view it.
  const { data: photoRows } = await supabaseAdmin
    .from("vehicle_photos")
    .select("id, vehicle_id, file_path, status, rejection_reason, sort_order, created_at")
    .eq("operator_id", auth.operatorId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  const urls = await signOperatorImages((photoRows ?? []).map((row) => String(row.file_path)));

  const vehicles = (data ?? []).map(({ seat_layout, office_seats, ...vehicle }) => ({
    ...vehicle,
    layout: asSeatLayout(seat_layout),
    officeSeats: defaultOfficeSeats(office_seats, seatLabels(asSeatLayout(seat_layout))),
    hasSeatLayout: Boolean(seat_layout),
    photos: (photoRows ?? [])
      .filter((photo) => photo.vehicle_id === vehicle.id)
      .map((photo) => ({
        id: photo.id,
        status: photo.status,
        rejectionReason: photo.rejection_reason,
        url: urls.get(String(photo.file_path)) ?? null,
      })),
  }));
  return NextResponse.json({ success: true, vehicles });
}

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageVehicles");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const serviceType = typeof body.serviceType === "string" ? body.serviceType : "";
  const registrationNumber = typeof body.registrationNumber === "string" ? body.registrationNumber.trim().toUpperCase() : "";
  const make = typeof body.make === "string" ? body.make.trim() : null;
  const model = typeof body.model === "string" ? body.model.trim() : null;
  const capacity = typeof body.capacity === "number" && Number.isInteger(body.capacity) && body.capacity > 0 ? body.capacity : null;
  const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 60) || null : null;
  const features = body.features === undefined ? [] : parseVehicleFeatures(body.features);
  if (features === null) return jsonError("features must be a list", 400);

  if (!(SERVICE_TYPES as readonly string[]).includes(serviceType)) return jsonError("Unsupported serviceType", 400);
  if (!registrationNumber) return jsonError("registrationNumber is required", 400);

  const { data, error } = await supabaseAdmin
    .from("vehicles")
    .insert({
      operator_id: auth.operatorId,
      service_type: serviceType,
      registration_number: registrationNumber,
      make,
      model,
      capacity,
      display_name: displayName,
      features,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") return jsonError("A vehicle with this registration number already exists", 409);
    return jsonError("Unable to create vehicle", 500);
  }

  return NextResponse.json({ success: true, vehicle: data });
}
