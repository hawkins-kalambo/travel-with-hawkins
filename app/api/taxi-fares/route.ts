import { NextResponse } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Public, unauthenticated — mirrors GET /api/routes, which the intercity
// trip search already relies on to browse bookable options before a
// customer signs in for anything.
export async function GET() {
  const { data, error } = await supabaseAdmin
    .from("taxi_fares")
    .select(
      "id, origin_label, destination_label, fare, trip_kind, origin_place_code, destination_place_code, max_passengers, max_bags, travel_minutes, description, vehicle:vehicles(status), operator:operators(id, display_name, status)"
    )
    .eq("status", "active")
    .order("origin_label", { ascending: true });

  if (error) return jsonError("Unable to load taxi fares", 500);

  const fares = (data ?? [])
    .filter((row) => (row.operator as unknown as { status?: string } | null)?.status === "active")
    // A trip tied to a vehicle that's no longer verified isn't offered.
    .filter((row) => {
      const vehicle = row.vehicle as unknown as { status?: string } | null;
      return !vehicle || vehicle.status === "active";
    })
    .map((row) => {
      const operator = row.operator as unknown as { id: string; display_name: string };
      return {
        id: row.id,
        originLabel: row.origin_label,
        destinationLabel: row.destination_label,
        fare: row.fare,
        tripKind: row.trip_kind ?? "city",
        originPlaceCode: row.origin_place_code,
        destinationPlaceCode: row.destination_place_code,
        maxPassengers: row.max_passengers,
        maxBags: row.max_bags,
        travelMinutes: row.travel_minutes,
        description: row.description,
        operatorId: operator.id,
        operatorDisplayName: operator.display_name,
      };
    });

  return NextResponse.json({ success: true, taxiFares: fares });
}
