import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { countReservedSeats, seatsLeft } from "@/lib/seatAvailability";
import { countOfficeSeats, NO_OFFICE_SEATS } from "@/lib/officeSeatsServer";
import { isDepartureInPast } from "@/lib/departureSchedule";
import { signOperatorImages } from "@/lib/operatorMedia";
import { loadStops, toSegmentStops } from "@/lib/operatorRoutes";
import { addMinutesToTime, dayOffset } from "@/lib/routeStops";
import { boardingChoices, routePoints, segmentBetween } from "@/lib/routeSegments";
import { featureLabel } from "@/lib/vehicleFeatures";
import { loadRatingSummaries } from "@/lib/tripReviewsServer";
import { publicRating } from "@/lib/tripReviews";

// The scheduled buses a traveller can pick for some routes on one date, for
// the results page and the homepage. It is shown publicly, so it only ever returns:
//   - published trips with a set time that hasn't passed;
//   - on active routes of ACTIVE operators;
//   - the bus's public details (name, features, seats), never its
//     registration number, and only ADMIN-APPROVED photos and logos,
//     through 1-hour signed links;
//   - seat counts, never passenger details.

type RouteRow = {
  id: string;
  fare: number | null;
  status: string;
  arrival_minutes: number | null;
  origin_district?: string | null;
  destination_district?: string | null;
  operator?: { id?: string; display_name?: string | null; status?: string | null; logo_path?: string | null } | null;
};

/**
 * Buses for these routes on one date, earliest first; null when they can't be
 * loaded. With `between`, times and fares are for that part of each route, and
 * buses that don't sell it are left out. The date is the day the bus leaves
 * its first stop; `journey.day` says when a later stop falls on the next day.
 */
export async function loadBuses(routeIds: string[], travelDate: string, between?: { from: string; to: string }) {
  if (!routeIds.length) return [];
  const { data: routeRows, error: routeError } = await supabaseAdmin
    .from("routes")
    .select("id, fare, status, arrival_minutes, origin_district, destination_district, operator:operators(id, display_name, status, logo_path)")
    .in("id", routeIds);
  if (routeError) return null;

  const routes = ((routeRows ?? []) as unknown as RouteRow[]).filter(
    (route) => route.status === "active" && route.operator?.status === "active"
  );
  if (!routes.length) return [];
  const routeById = new Map(routes.map((route) => [route.id, route]));

  const { data: departureRows, error: departureError } = await supabaseAdmin
    .from("route_departures")
    .select("id, route_id, travel_date, departure_time, capacity, status")
    .in("route_id", routes.map((route) => route.id))
    .eq("travel_date", travelDate)
    .eq("status", "published")
    .not("departure_time", "is", null);
  if (departureError) return null;

  const departures = (departureRows ?? []).filter(
    (row) => !isDepartureInPast(String(row.travel_date), String(row.departure_time))
  );
  if (!departures.length) return [];
  const departureIds = departures.map((row) => String(row.id));

  const [linksRes, bookingsRes, office] = await Promise.all([
    supabaseAdmin.from("departure_vehicles").select("departure_id, vehicle_id").in("departure_id", departureIds),
    supabaseAdmin.from("bookings").select("departure_id, seats, status, booking_fee_status, booking_expires_at").in("departure_id", departureIds),
    countOfficeSeats(departureIds),
  ]);
  if (linksRes.error || bookingsRes.error) return null;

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
  if (vehiclesRes.error || photosRes.error) return null;

  const vehicleById = new Map((vehiclesRes.data ?? []).map((vehicle) => [String(vehicle.id), vehicle]));
  // Stars from past travellers, once an operator has enough ratings.
  const ratings = await loadRatingSummaries(routes.map((route) => String(route.operator?.id ?? "")));
  const logoPaths = routes.map((route) => route.operator?.logo_path).filter((path): path is string => Boolean(path));
  const urls = await signOperatorImages([...logoPaths, ...(photosRes.data ?? []).map((photo) => String(photo.file_path))]);

  return departures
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
      const atOffice = office.get(String(row.id)) ?? NO_OFFICE_SEATS;
      const left = seatsLeft(capacity, held + atOffice.sold + atOffice.kept);
      const logoPath = route.operator?.logo_path;

      const startTime = String(row.departure_time).slice(0, 5);
      const stops = toSegmentStops(stopRows, route.id);
      const at = (minutes: number) => ({ time: addMinutesToTime(startTime, minutes), day: dayOffset(startTime, minutes) });

      // The traveller's part of a town-to-town route.
      const towns = { origin: route.origin_district ?? "", destination: route.destination_district ?? "", fare: route.fare, arrivalMinutes: route.arrival_minutes };
      const points = towns.destination ? routePoints(towns, stops) : [];
      const segment = between && towns.destination ? segmentBetween(points, between.from, between.to) : null;
      const whole = !between || !towns.destination || (towns.origin === between.from && towns.destination === between.to);
      if (!segment && !whole) return null;

      const departureTime = segment ? at(segment.from.minutes ?? 0).time : startTime;
      const arrivalMinutes = segment ? segment.to.minutes : route.arrival_minutes;
      return {
        departureId: row.id,
        routeId: route.id,
        departureTime,
        stops: (segment ? boardingChoices(points, stops, segment.from) : stops)
          .map((stop) => ({ id: stop.id, label: stop.label, time: at(stop.minutesAfterStart).time })),
        arrivalTime: arrivalMinutes ? at(arrivalMinutes).time : null,
        fare: segment?.fare || route.fare,
        journey: segment
          ? {
              whole: segment.whole,
              dropoffStopId: segment.to.stopId,
              day: at(segment.from.minutes ?? 0).day,
              minutes: arrivalMinutes ? arrivalMinutes - (segment.from.minutes ?? 0) : null,
              // Every place people can get on or off, with its price from the start.
              points: points.map((point) => ({ place: point.place, fare: point.fare, ...(point.minutes === null ? { time: null, day: 0 } : at(point.minutes)) })),
            }
          : null,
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
    .sort((a, b) => (a.journey?.day ?? 0) - (b.journey?.day ?? 0) || a.departureTime.localeCompare(b.departureTime));
}
