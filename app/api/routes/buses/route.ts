import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { countReservedSeats, seatsLeft } from "@/lib/seatAvailability";
import { isDepartureInPast } from "@/lib/departureSchedule";
import { signOperatorImages } from "@/lib/operatorMedia";
import { loadStops } from "@/lib/operatorRoutes";
import { addMinutesToTime } from "@/lib/routeStops";
import { featureLabel } from "@/lib/vehicleFeatures";
import { loadRatingSummaries } from "@/lib/tripReviewsServer";
import { publicRating } from "@/lib/tripReviews";

// Bus choice part 3: the scheduled buses a traveller can pick for their
// route options on one date. Public, so it only ever returns:
//   - published trips with a set time that hasn't passed;
//   - on active routes of ACTIVE operators;
//   - the bus's public details (name, features, seats) — never its
//     registration number — and only ADMIN-APPROVED photos and logos,
//     through 1-hour signed links;
//   - seat counts, never passenger details.
const UUID = /^[0-9a-f-]{36}$/i;

type RouteRow = {
  id: string;
  fare: number | null;
  status: string;
  arrival_minutes: number | null;
  operator?: { id?: string; display_name?: string | null; status?: string | null; logo_path?: string | null } | null;
};

export async function GET(request: NextRequest) {
  if (await isRateLimited(`route-buses:${getClientIp(request)}`, 60, 60)) {
    return jsonError("Too many requests. Please try again shortly.", 429);
  }

  const params = new URL(request.url).searchParams;
  const routeIds = Array.from(
    new Set((params.get("routeIds") ?? "").split(",").map((id) => id.trim()).filter((id) => UUID.test(id)))
  ).slice(0, 20);
  const travelDate = params.get("travelDate")?.trim() ?? "";
  if (!routeIds.length) return jsonError("routeIds is required", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate)) return jsonError("travelDate must be YYYY-MM-DD", 400);

  const { data: routeRows, error: routeError } = await supabaseAdmin
    .from("routes")
    .select("id, fare, status, arrival_minutes, operator:operators(id, display_name, status, logo_path)")
    .in("id", routeIds);
  if (routeError) return jsonError("Unable to load buses right now", 500);

  const routes = ((routeRows ?? []) as unknown as RouteRow[]).filter(
    (route) => route.status === "active" && route.operator?.status === "active"
  );
  if (!routes.length) return NextResponse.json({ success: true, buses: [] });
  const routeById = new Map(routes.map((route) => [route.id, route]));

  const { data: departureRows, error: departureError } = await supabaseAdmin
    .from("route_departures")
    .select("id, route_id, travel_date, departure_time, capacity, status")
    .in("route_id", routes.map((route) => route.id))
    .eq("travel_date", travelDate)
    .eq("status", "published")
    .not("departure_time", "is", null);
  if (departureError) return jsonError("Unable to load buses right now", 500);

  const departures = (departureRows ?? []).filter(
    (row) => !isDepartureInPast(String(row.travel_date), String(row.departure_time))
  );
  if (!departures.length) return NextResponse.json({ success: true, buses: [] });
  const departureIds = departures.map((row) => String(row.id));

  const [linksRes, bookingsRes] = await Promise.all([
    supabaseAdmin.from("departure_vehicles").select("departure_id, vehicle_id").in("departure_id", departureIds),
    supabaseAdmin.from("bookings").select("departure_id, seats, status, booking_fee_status, booking_expires_at").in("departure_id", departureIds),
  ]);
  if (linksRes.error || bookingsRes.error) return jsonError("Unable to load buses right now", 500);

  const vehicleByDeparture = new Map((linksRes.data ?? []).map((link) => [String(link.departure_id), String(link.vehicle_id)]));
  // Boarding stops the operator set for each route (none on older routes:
  // the bus then boards at the route's starting town).
  const stopRows = await loadStops(routes.map((route) => route.id));
  const vehicleIds = Array.from(new Set(vehicleByDeparture.values()));

  const [vehiclesRes, photosRes] = vehicleIds.length
    ? await Promise.all([
        supabaseAdmin.from("vehicles").select("id, display_name, make, model, capacity, features, status").in("id", vehicleIds),
        supabaseAdmin
          .from("vehicle_photos")
          .select("vehicle_id, file_path, sort_order")
          .in("vehicle_id", vehicleIds)
          .eq("status", "approved")
          .order("sort_order", { ascending: true }),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (vehiclesRes.error || photosRes.error) return jsonError("Unable to load buses right now", 500);

  const vehicleById = new Map((vehiclesRes.data ?? []).map((vehicle) => [String(vehicle.id), vehicle]));
  // Stars from past travellers, once an operator has enough ratings.
  const ratings = await loadRatingSummaries(routes.map((route) => String(route.operator?.id ?? "")));
  const logoPaths = routes.map((route) => route.operator?.logo_path).filter((path): path is string => Boolean(path));
  const urls = await signOperatorImages([...logoPaths, ...(photosRes.data ?? []).map((photo) => String(photo.file_path))]);

  const buses = departures
    .map((row) => {
      const route = routeById.get(String(row.route_id));
      if (!route) return null;
      const vehicleId = vehicleByDeparture.get(String(row.id));
      const vehicle = vehicleId ? vehicleById.get(vehicleId) : undefined;
      // A trip whose bus has been taken off the road isn't offered.
      if (vehicleId && (!vehicle || vehicle.status !== "active")) return null;

      const held = countReservedSeats(
        (bookingsRes.data ?? [])
          .filter((booking) => booking.departure_id === row.id)
          .map((booking) => ({
            seats: booking.seats as number | null,
            status: booking.status as string | null,
            bookingFeeStatus: booking.booking_fee_status as string | null,
            bookingExpiresAt: booking.booking_expires_at as string | null,
          }))
      );
      const capacity = Number(row.capacity) || 0;
      const left = seatsLeft(capacity, held);
      const logoPath = route.operator?.logo_path;

      const departureTime = String(row.departure_time).slice(0, 5);
      return {
        departureId: row.id,
        routeId: route.id,
        departureTime,
        stops: stopRows
          .filter((stop) => stop.route_id === route.id)
          .sort((a, b) => a.position - b.position)
          .map((stop) => ({ id: stop.id, label: stop.label, time: addMinutesToTime(departureTime, stop.minutes_after_start) })),
        arrivalTime: route.arrival_minutes ? addMinutesToTime(departureTime, route.arrival_minutes) : null,
        fare: route.fare,
        capacity,
        seatsLeft: left,
        available: left > 0,
        operator: {
          name: route.operator?.display_name ?? "Operator",
          logoUrl: logoPath ? urls.get(logoPath) ?? null : null,
          rating: publicRating(ratings.get(String(route.operator?.id ?? ""))),
        },
        vehicle: vehicle
          ? {
              name: vehicle.display_name || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Bus",
              features: ((vehicle.features as string[] | null) ?? []).map(featureLabel),
              photos: (photosRes.data ?? [])
                .filter((photo) => photo.vehicle_id === vehicle.id)
                .map((photo) => urls.get(String(photo.file_path)))
                .filter((url): url is string => Boolean(url)),
            }
          : null,
      };
    })
    .filter((bus): bus is NonNullable<typeof bus> => bus !== null)
    .sort((a, b) => a.departureTime.localeCompare(b.departureTime));

  return NextResponse.json({ success: true, buses });
}
