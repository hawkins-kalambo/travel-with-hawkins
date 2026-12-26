// Browser-side lookups shared by the bus results (/trips) and checkout
// (/book) pages. They call the same public APIs the home page booking
// pop-up already uses, so both screens see the same routes and buses.

import { planTrip, type TripPlan } from "@/lib/places";
import { fetchActiveRoutes, fetchRoutesBetween, type ActiveRoute } from "@/lib/routesClient";
import type { ActiveUniversity } from "@/lib/universitiesClient";
import { parseBusesResponse, type BusOption, type CampusTrip, type GeneralTrip } from "@/lib/tripSearch";

export type ResolvedTrip = CampusTrip | GeneralTrip;

/** Turns From/To into a trip the booking API understands, or null. */
export function resolveTrip(from: string, to: string, universities: readonly ActiveUniversity[]): ResolvedTrip | null {
  const plan: TripPlan = planTrip(from, to, universities.map((university) => university.name));
  if (plan.kind === "campus") {
    return {
      kind: "campus",
      homeDistrict: plan.homeDistrict,
      university: plan.university,
      universityId: universities.find((university) => university.name === plan.university)?.id,
      direction: plan.direction,
    };
  }
  if (plan.kind === "general") return { kind: "general", origin: plan.origin, destination: plan.destination };
  return null;
}

export async function lookupRoutes(trip: ResolvedTrip): Promise<ActiveRoute[]> {
  if (trip.kind === "general") return fetchRoutesBetween(trip.origin, trip.destination);
  if (!trip.universityId) return [];
  return fetchActiveRoutes(trip.homeDistrict, { universityId: trip.universityId }, trip.direction);
}

export async function lookupBuses(routeIds: readonly string[], travelDate: string, trip: ResolvedTrip): Promise<BusOption[]> {
  if (!routeIds.length || !travelDate) return [];
  try {
    const params = new URLSearchParams({ routeIds: routeIds.join(","), travelDate });
    if (trip.kind === "general") {
      params.set("from", trip.origin);
      params.set("to", trip.destination);
    }
    const res = await fetch(`/api/routes/buses?${params.toString()}`, { cache: "no-store" });
    if (!res.ok) return [];
    return parseBusesResponse(await res.json());
  } catch {
    return [];
  }
}

/** Today's date in Malawi (UTC+2, no daylight saving), as YYYY-MM-DD. */
export function malawiToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
