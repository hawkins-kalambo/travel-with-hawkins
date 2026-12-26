import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { countReservedSeats } from "@/lib/seatAvailability";
import { countOfficeSeats, NO_OFFICE_SEATS } from "@/lib/officeSeatsServer";
import { routeLabel, type NamedRoute } from "@/lib/routeNames";

// An operator's setup checklist (who each step waits on) and their next
// trips with seats sold. The operator's Home screen and the admin's page for
// that operator show the same thing.

export type OperatorOverview = {
  checklist: {
    companyApproved: boolean;
    serviceStatus: string;
    busesApproved: number;
    busesWaiting: number;
    busesWithSeatMap: number;
    routesLive: number;
    routesSubmitted: number;
    routesToFix: number;
    routesDraft: number;
    fareChangesWaiting: number;
    upcomingTrips: number;
  };
  upcoming: { id: unknown; label: string; travelDate: unknown; departureTime: string | null; capacity: unknown; seatsSold: number; seatsOnBoard: number; seatsKept: number }[];
  /** The last day with a trip on sale, so the operator knows when to add more. */
  lastTripDate: string | null;
  /** Papers of the company, its buses and drivers that have run out or soon will. */
  papers: { expired: number; expiring: number };
  /** Paid airport and tour bookings waiting for this company to say yes or no. */
  transfersWaiting: number;
};

export async function buildOperatorOverview(operatorId: string, operatorStatus: string, limit = 5): Promise<OperatorOverview | null> {
  const today = malawiToday();

  const [approvalRes, vehiclesRes, routesRes, papersRes, transfersRes] = await Promise.all([
    supabaseAdmin.from("service_approvals").select("service_type, status").eq("operator_id", operatorId),
    supabaseAdmin.from("vehicles").select("id, status, service_type, seat_layout").eq("operator_id", operatorId),
    supabaseAdmin
      .from("routes")
      .select("id, origin_district, destination_district, status, review_status, pending_fare, pending_stops, route_type, direction, university:universities(name)")
      .eq("operator_id", operatorId),
    supabaseAdmin.from("operator_documents").select("status").eq("operator_id", operatorId).in("status", ["expired", "expiring"]),
    supabaseAdmin
      .from("bookings")
      .select("booking_id")
      .eq("operator_id", operatorId)
      .eq("payment_mode", "full_upfront")
      .eq("fare_status", "paid")
      .eq("partner_status", "pending")
      .limit(50),
  ]);
  if (approvalRes.error || vehiclesRes.error || routesRes.error) return null;

  const intercity = (approvalRes.data ?? []).find((a) => a.service_type === "intercity");
  const buses = (vehiclesRes.data ?? []).filter((v) => v.service_type === "intercity");
  const allRoutes = routesRes.data ?? [];
  // The setup steps are about town to town routes the company adds itself.
  // Student routes are set up by Travel with Hawkins, and still count as live.
  const routes = allRoutes.filter((r) => r.route_type === "general");
  const liveRouteIds = allRoutes.filter((r) => r.status === "active").map((r) => r.id);

  let upcoming: OperatorOverview["upcoming"] = [];
  let upcomingCount = 0;
  let lastTripDate: string | null = null;
  if (liveRouteIds.length) {
    const { data: last } = await supabaseAdmin
      .from("route_departures")
      .select("travel_date")
      .in("route_id", liveRouteIds)
      .gte("travel_date", today)
      .eq("status", "published")
      .order("travel_date", { ascending: false })
      .limit(1);
    lastTripDate = Array.isArray(last) && last[0]?.travel_date ? String(last[0].travel_date) : null;
    const { data: deps, count } = await supabaseAdmin
      .from("route_departures")
      .select("id, route_id, travel_date, departure_time, capacity, status", { count: "exact" })
      .in("route_id", liveRouteIds)
      .gte("travel_date", today)
      .eq("status", "published")
      .order("travel_date", { ascending: true })
      .order("departure_time", { ascending: true })
      .limit(limit);
    upcomingCount = count ?? (deps ?? []).length;
    const ids = (deps ?? []).map((d) => d.id);
    const { data: bookings } = ids.length
      ? await supabaseAdmin.from("bookings").select("departure_id, seats, status, booking_fee_status, booking_expires_at, boarded_at").in("departure_id", ids)
      : { data: [] as Record<string, unknown>[] };
    const office = await countOfficeSeats(ids.map(String));
    const routeById = new Map(allRoutes.map((r) => [r.id, r]));
    upcoming = (deps ?? []).map((d) => {
      const route = routeById.get(d.route_id);
      const sold = countReservedSeats(
        (bookings ?? [])
          .filter((b) => b.departure_id === d.id)
          .map((b) => ({
            seats: b.seats as number | null,
            status: b.status as string | null,
            bookingFeeStatus: b.booking_fee_status as string | null,
            bookingExpiresAt: b.booking_expires_at as string | null,
          }))
      );
      return {
        id: d.id,
        label: route ? routeLabel(route as NamedRoute) : "Trip",
        travelDate: d.travel_date,
        departureTime: d.departure_time ? String(d.departure_time).slice(0, 5) : null,
        capacity: d.capacity,
        seatsSold: sold + (office.get(String(d.id)) ?? NO_OFFICE_SEATS).sold,
        seatsKept: (office.get(String(d.id)) ?? NO_OFFICE_SEATS).kept,
        seatsOnBoard: (bookings ?? [])
          .filter((b) => b.departure_id === d.id && b.boarded_at && b.status !== "Cancelled" && b.status !== "Expired")
          .reduce((total, b) => total + (Number(b.seats) || 1), 0),
      };
    });
  }

  const count = (status: string) => routes.filter((r) => r.review_status === status).length;
  return {
    checklist: {
      companyApproved: operatorStatus === "active",
      serviceStatus: intercity?.status ?? "none",
      busesApproved: buses.filter((b) => b.status === "active").length,
      busesWaiting: buses.filter((b) => b.status === "pending").length,
      busesWithSeatMap: buses.filter((b) => b.status !== "retired" && b.seat_layout).length,
      routesLive: liveRouteIds.length,
      routesSubmitted: count("submitted"),
      routesToFix: count("changes_requested"),
      routesDraft: count("draft"),
      fareChangesWaiting: routes.filter((r) => r.pending_fare !== null || Boolean(r.pending_stops)).length,
      upcomingTrips: upcomingCount,
    },
    upcoming,
    lastTripDate,
    papers: {
      expired: (papersRes.data ?? []).filter((d) => d.status === "expired").length,
      expiring: (papersRes.data ?? []).filter((d) => d.status === "expiring").length,
    },
    transfersWaiting: (transfersRes.data ?? []).length,
  };
}
