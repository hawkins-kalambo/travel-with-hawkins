import { MALAWI_PLACES } from "@/lib/malawiPlaces";

export const MALAWI_DISTRICTS = [
  "Balaka",
  "Blantyre",
  "Chikwawa",
  "Chiradzulu",
  "Chitipa",
  "Dedza",
  "Dowa",
  "Karonga",
  "Kasungu",
  "Likoma",
  "Lilongwe",
  "Machinga",
  "Mangochi",
  "Mchinji",
  "Mulanje",
  "Mwanza",
  "Mzimba",
  "Neno",
  "Nkhata Bay",
  "Nkhotakota",
  "Nsanje",
  "Ntcheu",
  "Ntchisi",
  "Phalombe",
  "Rumphi",
  "Salima",
  "Thyolo",
  "Zomba",
] as const;

// Cities that aren't also a district name. Lilongwe, Blantyre and Zomba are
// both, so they're already above; Mzuzu City sits inside Mzimba district.
export const MALAWI_CITIES_NOT_DISTRICTS = ["Mzuzu City"] as const;

// Every town or city you can book from or to (everything but universities):
// the 28 districts plus Mzuzu City, in alphabetical order. Use this, not
// MALAWI_DISTRICTS, for booking pickers, route and pickup-point validation.
export const MALAWI_TOWNS: readonly string[] = [...MALAWI_DISTRICTS, ...MALAWI_CITIES_NOT_DISTRICTS].sort((a, b) => a.localeCompare(b));

// Places a bus route can start or end in: every town and trading centre
// travellers can search, except Likoma, an island reached by the Ilala ferry,
// not by road. Operators choose from this list so their routes match what
// travellers search for.
const BUS_PLACES = MALAWI_PLACES.filter((place) => place.name !== "Likoma");
export const BUS_ROUTE_TOWNS: readonly string[] = BUS_PLACES.map((place) => place.name).sort((a, b) => a.localeCompare(b));

/** Trading centres and turn-offs on the main roads: every place that isn't already in MALAWI_TOWNS. */
export const TRADING_CENTRES: readonly string[] = BUS_ROUTE_TOWNS.filter((place) => !MALAWI_TOWNS.includes(place));

/** The same places by district, for a long list that is easy to look through. */
export const BUS_ROUTE_TOWNS_BY_DISTRICT: readonly { district: string; places: string[] }[] = MALAWI_DISTRICTS.flatMap((district) => {
  const places = BUS_PLACES.filter((place) => place.district === district).map((place) => place.name);
  return places.length ? [{ district, places }] : [];
});

/** The place as written in BUS_ROUTE_TOWNS, matching case, spacing and other names loosely; null if not a bus place. */
export function canonicalBusTown(value: unknown): string | null {
  const wanted = String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!wanted) return null;
  const place = BUS_PLACES.find((item) => item.name.toLowerCase() === wanted) ?? BUS_PLACES.find((item) => item.also?.some((name) => name.toLowerCase() === wanted));
  return place?.name ?? null;
}

// Quick picks in the operator's route editor: journeys between the cities
// and the main regional towns. Any two towns in BUS_ROUTE_TOWNS can still be
// chosen.
export const QUICK_PICK_ROUTES: readonly [string, string][] = [
  ["Lilongwe", "Blantyre"],
  ["Lilongwe", "Mzuzu City"],
  ["Blantyre", "Mzuzu City"],
  ["Mzuzu City", "Karonga"],
  ["Karonga", "Chitipa"],
  ["Blantyre", "Zomba"],
  ["Lilongwe", "Zomba"],
  ["Lilongwe", "Mchinji"],
  ["Lilongwe", "Salima"],
  ["Lilongwe", "Mangochi"],
  ["Lilongwe", "Kasungu"],
  ["Mzuzu City", "Nkhata Bay"],
  ["Mzuzu City", "Rumphi"],
  ["Blantyre", "Mulanje"],
  ["Blantyre", "Nsanje"],
];

export const MALAWI_PUBLIC_UNIVERSITIES = [
  "Kamuzu University of Health Sciences (KUHeS)",
  "Lilongwe University of Agriculture and Natural Resources (LUANAR)",
  "Malawi University of Business and Applied Sciences (MUBAS)",
  "Malawi University of Science and Technology (MUST)",
  "Mzuzu University (MZUNI)",
  "University of Malawi (UNIMA)",
] as const;
