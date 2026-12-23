// Public car hire listings and taxi fares, shared by the public APIs
// (GET /api/car-hire-listings, GET /api/taxi-fares) and the server-rendered
// service pages (/car-hire, /airport-taxi). Only active listings from
// active operators are returned.

import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type CarHireListing = {
  id: string;
  dailyRate: number;
  driverIncluded: boolean;
  operatorId: string;
  operatorDisplayName: string;
  vehicleLabel: string;
  capacity: number | null;
};

// What the booking pop-up needs to know about a taxi trip.
export type TaxiFare = Pick<TaxiFareListing, "id" | "originLabel" | "destinationLabel" | "fare" | "operatorId" | "operatorDisplayName"> & { tripKind?: string };

export type TaxiFareListing = {
  id: string;
  originLabel: string;
  destinationLabel: string;
  fare: number;
  tripKind: string;
  originPlaceCode: string | null;
  destinationPlaceCode: string | null;
  maxPassengers: number | null;
  maxBags: number | null;
  travelMinutes: number | null;
  description: string | null;
  operatorId: string;
  operatorDisplayName: string;
};

/** Throws when the database query fails, so callers decide how to show it. */
export async function listCarHireListings(): Promise<CarHireListing[]> {
  const { data, error } = await supabaseAdmin
    .from("car_hire_listings")
    .select(
      "id, daily_rate, driver_included, operator:operators(id, display_name, status), vehicle:vehicles(registration_number, make, model, capacity)"
    )
    .eq("status", "active")
    .order("daily_rate", { ascending: true });

  if (error) throw error;

  return (data ?? [])
    .filter((row) => (row.operator as unknown as { status?: string } | null)?.status === "active")
    .map((row) => {
      const operator = row.operator as unknown as { id: string; display_name: string };
      const vehicle = row.vehicle as unknown as { registration_number: string; make: string | null; model: string | null; capacity: number | null };
      return {
        id: row.id,
        dailyRate: row.daily_rate,
        driverIncluded: row.driver_included,
        operatorId: operator.id,
        operatorDisplayName: operator.display_name,
        vehicleLabel: [vehicle.make, vehicle.model].filter(Boolean).join(" ") || vehicle.registration_number,
        capacity: vehicle.capacity,
      };
    });
}

/** All active fares, every trip kind (city taxi, airport and tourist trips). */
export async function listTaxiFares(): Promise<TaxiFareListing[]> {
  const { data, error } = await supabaseAdmin
    .from("taxi_fares")
    .select(
      "id, origin_label, destination_label, fare, trip_kind, origin_place_code, destination_place_code, max_passengers, max_bags, travel_minutes, description, vehicle:vehicles(status), operator:operators(id, display_name, status)"
    )
    .eq("status", "active")
    .order("origin_label", { ascending: true });

  if (error) throw error;

  return (data ?? [])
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
}

export { isCityTaxi } from "@/lib/serviceKinds";
