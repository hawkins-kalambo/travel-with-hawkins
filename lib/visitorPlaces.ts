import { MALAWI_DISTRICTS } from "@/lib/tripSearchData";

// Fixed places for visitor transfers, so partners and travellers pick the
// same names ("Kamuzu International Airport (LLW)", not five spellings of
// it) and a code can be stored alongside the label on taxi_fares.
// Pure — safe for client and server.

export type TripKind = "city" | "airport_pickup" | "airport_dropoff" | "destination_trip";

export const TRIP_KINDS: { value: TripKind; label: string; help: string }[] = [
  { value: "airport_pickup", label: "Airport pickup", help: "From the airport to a town, hotel or lodge" },
  { value: "airport_dropoff", label: "Airport drop-off", help: "From a town, hotel or lodge to the airport" },
  { value: "destination_trip", label: "Trip to a tourist place", help: "e.g. Lilongwe to Cape Maclear" },
  { value: "city", label: "Local taxi trip", help: "Short trips within or between towns" },
];

export type VisitorPlace = { code: string; label: string; kind: "airport" | "destination" | "town"; region: "North" | "Central" | "South"; nearTown?: string };

export const AIRPORTS: VisitorPlace[] = [
  { code: "LLW", label: "Kamuzu International Airport (LLW)", kind: "airport", region: "Central", nearTown: "Lilongwe" },
  { code: "BLZ", label: "Chileka International Airport (BLZ)", kind: "airport", region: "South", nearTown: "Blantyre" },
];

export const TOURIST_DESTINATIONS: VisitorPlace[] = [
  { code: "cape-maclear", label: "Cape Maclear (Lake Malawi)", kind: "destination", region: "South", nearTown: "Mangochi" },
  { code: "monkey-bay", label: "Monkey Bay", kind: "destination", region: "South", nearTown: "Mangochi" },
  { code: "mangochi-lakeshore", label: "Mangochi lakeshore lodges", kind: "destination", region: "South", nearTown: "Mangochi" },
  { code: "liwonde-np", label: "Liwonde National Park", kind: "destination", region: "South", nearTown: "Machinga" },
  { code: "majete", label: "Majete Wildlife Reserve", kind: "destination", region: "South", nearTown: "Chikwawa" },
  { code: "zomba-plateau", label: "Zomba Plateau", kind: "destination", region: "South", nearTown: "Zomba" },
  { code: "mulanje-mountain", label: "Mount Mulanje", kind: "destination", region: "South", nearTown: "Mulanje" },
  { code: "senga-bay", label: "Senga Bay (Lake Malawi)", kind: "destination", region: "Central", nearTown: "Salima" },
  { code: "nkhotakota", label: "Nkhotakota Wildlife Reserve", kind: "destination", region: "Central", nearTown: "Nkhotakota" },
  { code: "kasungu-np", label: "Kasungu National Park", kind: "destination", region: "Central", nearTown: "Kasungu" },
  { code: "dedza", label: "Dedza (pottery & rock art)", kind: "destination", region: "Central", nearTown: "Dedza" },
  { code: "nkhata-bay", label: "Nkhata Bay (Lake Malawi)", kind: "destination", region: "North", nearTown: "Nkhata Bay" },
  { code: "likoma-ferry", label: "Ilala ferry to Likoma Island (Nkhata Bay port)", kind: "destination", region: "North", nearTown: "Nkhata Bay" },
  { code: "nyika-np", label: "Nyika National Park", kind: "destination", region: "North", nearTown: "Rumphi" },
  { code: "vwaza-marsh", label: "Vwaza Marsh Wildlife Reserve", kind: "destination", region: "North", nearTown: "Rumphi" },
  { code: "livingstonia", label: "Livingstonia", kind: "destination", region: "North", nearTown: "Rumphi" },
];

const REGION_BY_DISTRICT: Record<string, VisitorPlace["region"]> = {
  Chitipa: "North", Karonga: "North", Likoma: "North", Mzimba: "North", Mzuzu: "North", "Nkhata Bay": "North", Rumphi: "North",
  Dedza: "Central", Dowa: "Central", Kasungu: "Central", Lilongwe: "Central", Mchinji: "Central", Nkhotakota: "Central", Ntcheu: "Central", Ntchisi: "Central", Salima: "Central",
};

// Districts plus Mzuzu city (a district list has no Mzuzu, but visitors go there).
export const TOWNS: VisitorPlace[] = [...MALAWI_DISTRICTS, "Mzuzu"].sort().map((district) => ({
  code: `town-${district.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  label: district,
  kind: "town" as const,
  region: REGION_BY_DISTRICT[district] ?? "South",
}));

export const ALL_VISITOR_PLACES: VisitorPlace[] = [...AIRPORTS, ...TOURIST_DESTINATIONS, ...TOWNS];

const BY_CODE = new Map(ALL_VISITOR_PLACES.map((place) => [place.code, place]));

export function placeByCode(code: string | null | undefined): VisitorPlace | undefined {
  return code ? BY_CODE.get(code) : undefined;
}

export function isTripKind(value: unknown): value is TripKind {
  return TRIP_KINDS.some((kind) => kind.value === value);
}

export type TransferInput = {
  tripKind: TripKind;
  originCode?: string;
  originLabel?: string;
  destinationCode?: string;
  destinationLabel?: string;
  fare: number;
  maxPassengers?: number | null;
  maxBags?: number | null;
  travelMinutes?: number | null;
  description?: string | null;
};

export type CleanTransfer = {
  trip_kind: TripKind;
  origin_label: string;
  destination_label: string;
  origin_place_code: string | null;
  destination_place_code: string | null;
  fare: number;
  max_passengers: number | null;
  max_bags: number | null;
  travel_minutes: number | null;
  description: string | null;
};

function optionalInt(value: unknown, min: number, max: number, name: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) return { ok: false, error: `${name} must be a whole number from ${min} to ${max}` };
  return { ok: true, value: number };
}

// Validates a partner's transfer (one priced trip). A catalogue code wins
// over typed text so the label is always the standard name; free text is
// allowed for a hotel/lodge/town not in the list, but never for the airport
// end of an airport trip.
export function validateTransfer(input: Record<string, unknown>): { ok: true; value: CleanTransfer } | { ok: false; error: string } {
  const tripKind = input.tripKind ?? "city";
  if (!isTripKind(tripKind)) return { ok: false, error: "Choose what kind of trip this is" };

  const end = (codeKey: string, labelKey: string) => {
    const code = typeof input[codeKey] === "string" ? (input[codeKey] as string).trim() : "";
    const place = placeByCode(code);
    const label = place?.label ?? (typeof input[labelKey] === "string" ? (input[labelKey] as string).trim().slice(0, 120) : "");
    return { code: place ? place.code : null, label, place };
  };
  const origin = end("originCode", "originLabel");
  const destination = end("destinationCode", "destinationLabel");

  if (!origin.label) return { ok: false, error: "Where does the trip start?" };
  if (!destination.label) return { ok: false, error: "Where does the trip end?" };
  if (origin.label.toLowerCase() === destination.label.toLowerCase()) return { ok: false, error: "The start and end must be different places" };
  if (tripKind === "airport_pickup" && origin.place?.kind !== "airport") return { ok: false, error: "An airport pickup must start at Kamuzu (LLW) or Chileka (BLZ) airport" };
  if (tripKind === "airport_dropoff" && destination.place?.kind !== "airport") return { ok: false, error: "An airport drop-off must end at Kamuzu (LLW) or Chileka (BLZ) airport" };

  const fare = Number(input.fare);
  if (!Number.isFinite(fare) || fare <= 0 || fare > 50_000_000) return { ok: false, error: "Enter the price in MWK" };

  const passengers = optionalInt(input.maxPassengers, 1, 80, "Passengers");
  if (!passengers.ok) return passengers;
  const bags = optionalInt(input.maxBags, 0, 200, "Bags");
  if (!bags.ok) return bags;
  const minutes = optionalInt(input.travelMinutes, 5, 2880, "Travel time");
  if (!minutes.ok) return minutes;
  if (tripKind !== "city" && passengers.value === null) return { ok: false, error: "How many passengers can travel?" };

  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (description.length > 600) return { ok: false, error: "Keep the description under 600 characters" };

  return {
    ok: true,
    value: {
      trip_kind: tripKind,
      origin_label: origin.label,
      destination_label: destination.label,
      origin_place_code: origin.code,
      destination_place_code: destination.code,
      fare: Math.round(fare),
      max_passengers: passengers.value,
      max_bags: bags.value,
      travel_minutes: minutes.value,
      description: description || null,
    },
  };
}

// Commission is a percentage of the price, rounded to whole kwacha.
export function commissionSplit(price: number, commissionPercent: number): { commission: number; partner: number } {
  const percent = Math.min(50, Math.max(0, Number(commissionPercent) || 0));
  const commission = Math.round((price * percent) / 100);
  return { commission, partner: price - commission };
}
