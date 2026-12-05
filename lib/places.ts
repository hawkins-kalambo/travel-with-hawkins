// Nationwide search (Dec 2026): travellers pick "From" and "To" places.
// A place is a town/district or a university. This turns a From/To pair
// into the kind of trip the existing route model understands:
//   town -> university : a student route, direction "to_university"
//   university -> town : a student route, direction "from_university"
//   town -> town       : a general route (route_type 'general',
//                        origin_district -> destination_district)
// University -> university isn't a route type we run.
import { MALAWI_DISTRICTS } from "@/lib/tripSearchData";
import type { JourneyDirection } from "@/lib/journeyDirection";

export type TripPlan =
  | { kind: "campus"; direction: JourneyDirection; homeDistrict: string; university: string }
  | { kind: "general"; origin: string; destination: string }
  | { kind: "invalid"; reason: string };

export function isTown(value: string): boolean {
  return (MALAWI_DISTRICTS as readonly string[]).includes(value);
}

export function planTrip(from: string, to: string, universities: readonly string[]): TripPlan {
  const fromTown = isTown(from);
  const toTown = isTown(to);
  const fromUni = universities.includes(from);
  const toUni = universities.includes(to);

  if ((!fromTown && !fromUni) || (!toTown && !toUni)) return { kind: "invalid", reason: "Choose where you're travelling from and to." };
  if (from === to) return { kind: "invalid", reason: "From and To must be different places." };
  if (fromTown && toUni) return { kind: "campus", direction: "to_university", homeDistrict: from, university: to };
  if (fromUni && toTown) return { kind: "campus", direction: "from_university", homeDistrict: to, university: from };
  if (fromTown && toTown) return { kind: "general", origin: from, destination: to };
  return { kind: "invalid", reason: "We don't run trips between two universities yet." };
}

// Old links used ?departure=&university=&direction=; map them onto From/To
// so bookmarked and shared links keep working.
export function legacyToFromTo(departure: string, university: string, direction: string): { from: string; to: string } {
  return direction === "from_university" ? { from: university, to: departure } : { from: departure, to: university };
}

export function tripLabel(from: string, to: string): string {
  return `${from} → ${to}`;
}
