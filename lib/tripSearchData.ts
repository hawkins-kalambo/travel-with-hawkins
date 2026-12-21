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

// Towns a bus route can start or end in: every town travellers can search,
// except Likoma, an island reached by the Ilala ferry, not by road. Operators
// choose from this list so their routes match what travellers search for.
export const BUS_ROUTE_TOWNS: readonly string[] = MALAWI_TOWNS.filter((town) => town !== "Likoma");

/** The town as written in BUS_ROUTE_TOWNS, matching case and spacing loosely; null if not a bus town. */
export function canonicalBusTown(value: unknown): string | null {
  const wanted = String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (wanted === "mzuzu") return "Mzuzu City";
  return BUS_ROUTE_TOWNS.find((town) => town.toLowerCase() === wanted) ?? null;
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
