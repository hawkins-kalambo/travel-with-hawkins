import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { loadBuses } from "@/lib/busesServer";
import { isDepartureInPast } from "@/lib/departureSchedule";
import { malawiToday } from "@/lib/documentExpiry";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// GET /api/trips/upcoming — public. The next few trips operators have posted,
// for the homepage. Same public details as /api/routes/buses, plus where each
// trip goes and when. Full buses are left out.
const TRIPS_SHOWN = 4;
const DATES_CHECKED = 3;

type RouteRow = {
  id: string;
  direction: string | null;
  origin_district: string;
  destination_district: string | null;
  university: { name?: string | null; status?: string | null } | null;
  operator: { status?: string | null } | null;
};

function ends(route: RouteRow): { from: string; to: string } | null {
  if (route.destination_district) return { from: route.origin_district, to: route.destination_district };
  const university = route.university?.status === "active" ? route.university.name : null;
  if (!university) return null;
  return route.direction === "from_university" ? { from: university, to: route.origin_district } : { from: route.origin_district, to: university };
}

export async function GET(request: NextRequest) {
  if (await isRateLimited(`upcoming-trips:${getClientIp(request)}`, 60, 60)) {
    return jsonError("Too many requests. Please try again shortly.", 429);
  }

  const { data: routeRows, error: routeError } = await supabaseAdmin
    .from("routes")
    .select("id, direction, origin_district, destination_district, university:universities(name, status), operator:operators(status)")
    .eq("status", "active");
  if (routeError) return jsonError("Unable to load trips right now", 500);

  const places = new Map(
    ((routeRows ?? []) as unknown as RouteRow[]).flatMap((route) => {
      const trip = route.operator?.status === "active" ? ends(route) : null;
      return trip ? [[route.id, trip] as const] : [];
    })
  );
  if (!places.size) return NextResponse.json({ success: true, trips: [] });

  const { data: departureRows, error: departureError } = await supabaseAdmin
    .from("route_departures")
    .select("route_id, travel_date, departure_time")
    .in("route_id", [...places.keys()])
    .eq("status", "published")
    .gte("travel_date", malawiToday())
    .not("departure_time", "is", null)
    .order("travel_date", { ascending: true })
    .order("departure_time", { ascending: true })
    .limit(60);
  if (departureError) return jsonError("Unable to load trips right now", 500);

  const routesByDate = new Map<string, Set<string>>();
  for (const row of departureRows ?? []) {
    const date = String(row.travel_date);
    if (isDepartureInPast(date, String(row.departure_time))) continue;
    routesByDate.set(date, (routesByDate.get(date) ?? new Set()).add(String(row.route_id)));
  }

  const trips = [];
  for (const [travelDate, routeIds] of [...routesByDate].slice(0, DATES_CHECKED)) {
    const buses = await loadBuses([...routeIds], travelDate);
    if (!buses) return jsonError("Unable to load trips right now", 500);
    for (const bus of buses) {
      const trip = places.get(bus.routeId);
      if (trip && bus.available) trips.push({ ...bus, ...trip, travelDate });
    }
    if (trips.length >= TRIPS_SHOWN) break;
  }

  return NextResponse.json(
    { success: true, trips: trips.slice(0, TRIPS_SHOWN) },
    // Shared by everyone on the homepage; a minute old is fresh enough, and
    // seats are always checked again when booking.
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } }
  );
}
