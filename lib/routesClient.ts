import { getJourneyPickupLabel, type JourneyDirection } from "@/lib/journeyDirection";

export type ActiveRoute = {
  id: string;
  fare: number;
  pickupLabel: string | null;
  districtPointLabel: string | null;
  campusPointLabel: string | null;
  direction: JourneyDirection;
  universityId: string | null;
  universityName: string | null;
  // Set on general (district-to-district) routes, see
  // 2026_09_05_route_types_and_requests.sql.
  destinationDistrict: string | null;
  // Who runs it — several operators can run the same towns.
  operatorName: string | null;
  /** Set when the trip is only part of the route: where to get on and off. */
  segment: { boardingStopId: string | null; boardingLabel: string; dropoffStopId: string | null; routeFrom: string; routeTo: string } | null;
};

function parseSegment(value: unknown): ActiveRoute["segment"] {
  const row = value as Record<string, unknown> | null | undefined;
  if (!row) return null;
  return {
    boardingStopId: row.boardingStopId ? String(row.boardingStopId) : null,
    boardingLabel: String(row.boardingLabel ?? ""),
    dropoffStopId: row.dropoffStopId ? String(row.dropoffStopId) : null,
    routeFrom: String(row.routeFrom ?? ""),
    routeTo: String(row.routeTo ?? ""),
  };
}

function parseRoutesResponse(data: unknown): ActiveRoute[] {
  const record = data as { success?: boolean; routes?: unknown } | null;
  if (!record?.success || !Array.isArray(record.routes)) return [];
  return record.routes
    .map((r): ActiveRoute => {
      const row = r as Record<string, unknown>;
      const pickupPoint = row.pickupPoint as Record<string, unknown> | null | undefined;
      const districtPickupPoint = row.districtPickupPoint as Record<string, unknown> | null | undefined;
      const university = row.university as Record<string, unknown> | null | undefined;
      const direction = row.direction === "from_university" ? "from_university" : "to_university";
      const campusPointLabel = pickupPoint?.label ? String(pickupPoint.label) : null;
      const districtPointLabel = districtPickupPoint?.label ? String(districtPickupPoint.label) : null;
      return {
        id: String(row.id ?? ""),
        fare: Number(row.fare ?? 0) || 0,
        pickupLabel: getJourneyPickupLabel(direction, districtPointLabel, campusPointLabel, "", ""),
        districtPointLabel,
        campusPointLabel,
        direction,
        universityId: row.university_id ? String(row.university_id) : null,
        universityName: university?.name ? String(university.name) : null,
        destinationDistrict: row.destination_district ? String(row.destination_district) : null,
        operatorName: (row.operator as Record<string, unknown> | null | undefined)?.display_name
          ? String((row.operator as Record<string, unknown>).display_name)
          : null,
        segment: parseSegment(row.segment),
      };
    })
    .filter((r) => r.id);
}

// Used by the booking form's district + university picker to resolve which
// — if any — active route(s) exist for a leg, mirroring the server-side
// resolution app/book/page.tsx already does for the search-driven flow.
// Falls back to an empty list on any failure; callers should treat that the
// same as "no configured route yet" rather than erroring the form.
//
// Pass universityId for a university-anchored leg. Omit it to list every
// active route from the home district, including general routes.
export async function fetchActiveRoutes(
  homeDistrict: string,
  destination: { universityId?: string },
  direction: JourneyDirection
): Promise<ActiveRoute[]> {
  try {
    const params = new URLSearchParams({ originDistrict: homeDistrict, direction, status: "active" });
    if (destination.universityId) params.set("universityId", destination.universityId);
    const res = await fetch(`/api/routes?${params.toString()}`, { cache: "no-store" });
    if (!res.ok) return [];
    return parseRoutesResponse(await res.json());
  } catch {
    return [];
  }
}

// Nationwide search: active general (town -> town) routes, e.g. Lilongwe ->
// Blantyre. These have route_type 'general', no university, and
// destination_district set (2026_09_05_route_types_and_requests.sql).
export async function fetchGeneralRoutes(origin: string, destination: string): Promise<ActiveRoute[]> {
  try {
    const params = new URLSearchParams({ originDistrict: origin, destinationDistrict: destination, type: "general", status: "active" });
    const res = await fetch(`/api/routes?${params.toString()}`, { cache: "no-store" });
    if (!res.ok) return [];
    return parseRoutesResponse(await res.json());
  } catch {
    return [];
  }
}

/** Every route that takes people between two places, including longer ones that stop at both. */
export async function fetchRoutesBetween(from: string, to: string): Promise<ActiveRoute[]> {
  try {
    const res = await fetch(`/api/routes/between?${new URLSearchParams({ from, to }).toString()}`, { cache: "no-store" });
    if (!res.ok) return [];
    return parseRoutesResponse(await res.json());
  } catch {
    return [];
  }
}
