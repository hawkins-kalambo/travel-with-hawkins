import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isTown } from "@/lib/places";
import { loadStops, toSegmentStops } from "@/lib/operatorRoutes";
import { routePoints, segmentBetween } from "@/lib/routeSegments";

// GET /api/routes/between?from=Jenda&to=Kasungu — public. Every route on sale
// that takes people from one place to the other: buses that run exactly that
// journey, and longer ones that stop at both places on the way. The fare is
// for the traveller's part of the route.

type RouteRow = {
  id: string;
  fare: number | null;
  origin_district: string;
  destination_district: string;
  arrival_minutes: number | null;
  operator: { display_name?: string | null; status?: string | null } | null;
  districtPickupPoint: { label?: string | null; status?: string | null } | null;
};

const COLUMNS =
  "id, fare, origin_district, destination_district, arrival_minutes, operator:operators(display_name, status), districtPickupPoint:district_pickup_points(label, status)";

export async function GET(request: NextRequest) {
  if (await isRateLimited(`routes-between:${getClientIp(request)}`, 60, 60)) {
    return jsonError("Too many requests. Please try again shortly.", 429);
  }
  const params = new URL(request.url).searchParams;
  const from = params.get("from")?.trim() ?? "";
  const to = params.get("to")?.trim() ?? "";
  if (!isTown(from) || !isTown(to) || from === to) return jsonError("Choose two different places", 400);

  const onSale = () => supabaseAdmin.from("routes").select(COLUMNS).eq("status", "active").not("destination_district", "is", null);
  const { data: stopRows, error: stopError } = await supabaseAdmin
    .from("route_stops")
    .select("route_id")
    .in("place", [from, to])
    .not("fare_from_start", "is", null);
  if (stopError) return jsonError("Unable to load routes right now", 500);
  const passing = [...new Set((stopRows ?? []).map((row) => String(row.route_id)))];

  const results = await Promise.all([
    onSale().eq("origin_district", from),
    onSale().eq("destination_district", to),
    ...(passing.length ? [onSale().in("id", passing)] : []),
  ]);
  if (results.some((result) => result.error)) return jsonError("Unable to load routes right now", 500);

  const rows = new Map(results.flatMap((result) => (result.data ?? []) as unknown as RouteRow[]).map((row) => [row.id, row]));
  const open = [...rows.values()].filter(
    (row) => row.operator?.status === "active" && (!row.districtPickupPoint || row.districtPickupPoint.status === "active")
  );
  const stops = await loadStops(open.map((row) => row.id));

  const routes = open.flatMap((row) => {
    const route = { origin: row.origin_district, destination: row.destination_district, fare: row.fare, arrivalMinutes: row.arrival_minutes };
    const segment = segmentBetween(routePoints(route, toSegmentStops(stops, row.id)), from, to);
    // A route without a fare yet is still offered end to end, "fare on request".
    const whole = row.origin_district === from && row.destination_district === to;
    if (!segment && !whole) return [];
    return [{
      id: row.id,
      fare: segment?.fare || row.fare,
      direction: "general",
      destination_district: to,
      operator: { display_name: row.operator?.display_name ?? null },
      districtPickupPoint: whole ? row.districtPickupPoint : null,
      segment: segment && !segment.whole
        ? { boardingStopId: segment.from.stopId, boardingLabel: segment.from.label, dropoffStopId: segment.to.stopId, routeFrom: row.origin_district, routeTo: row.destination_district }
        : null,
    }];
  });
  // Buses that run exactly this journey first, then the cheapest.
  routes.sort((a, b) => Number(Boolean(a.segment)) - Number(Boolean(b.segment)) || (a.fare ?? 0) - (b.fare ?? 0));
  return NextResponse.json({ success: true, routes });
}
