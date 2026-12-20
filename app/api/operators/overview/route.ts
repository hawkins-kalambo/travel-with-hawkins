import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { countReservedSeats } from "@/lib/seatAvailability";

// What the operator's Home screen needs: the setup checklist (who each step
// waits on) and the next trips with seats sold.

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const today = malawiToday();

  const [approvalRes, vehiclesRes, routesRes] = await Promise.all([
    supabaseAdmin.from("service_approvals").select("service_type, status").eq("operator_id", auth.operatorId),
    supabaseAdmin.from("vehicles").select("id, status, service_type").eq("operator_id", auth.operatorId),
    supabaseAdmin
      .from("routes")
      .select("id, origin_district, destination_district, status, review_status, pending_fare")
      .eq("operator_id", auth.operatorId)
      .eq("route_type", "general"),
  ]);
  if (approvalRes.error || vehiclesRes.error || routesRes.error) return jsonError("Unable to load your overview", 500);

  const intercity = (approvalRes.data ?? []).find((a) => a.service_type === "intercity");
  const buses = (vehiclesRes.data ?? []).filter((v) => v.service_type === "intercity");
  const routes = routesRes.data ?? [];
  const liveRouteIds = routes.filter((r) => r.status === "active").map((r) => r.id);

  let upcoming: Record<string, unknown>[] = [];
  let upcomingCount = 0;
  if (liveRouteIds.length) {
    const { data: deps, count } = await supabaseAdmin
      .from("route_departures")
      .select("id, route_id, travel_date, departure_time, capacity, status", { count: "exact" })
      .in("route_id", liveRouteIds)
      .gte("travel_date", today)
      .eq("status", "published")
      .order("travel_date", { ascending: true })
      .order("departure_time", { ascending: true })
      .limit(5);
    upcomingCount = count ?? (deps ?? []).length;
    const ids = (deps ?? []).map((d) => d.id);
    const { data: bookings } = ids.length
      ? await supabaseAdmin.from("bookings").select("departure_id, seats, status, booking_fee_status, booking_expires_at").in("departure_id", ids)
      : { data: [] as Record<string, unknown>[] };
    const routeById = new Map(routes.map((r) => [r.id, r]));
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
        label: route ? `${route.origin_district} → ${route.destination_district}` : "Trip",
        travelDate: d.travel_date,
        departureTime: d.departure_time ? String(d.departure_time).slice(0, 5) : null,
        capacity: d.capacity,
        seatsSold: sold,
      };
    });
  }

  const count = (status: string) => routes.filter((r) => r.review_status === status).length;
  return NextResponse.json({
    success: true,
    checklist: {
      companyApproved: auth.operatorStatus === "active",
      serviceStatus: intercity?.status ?? "none",
      busesApproved: buses.filter((b) => b.status === "active").length,
      busesWaiting: buses.filter((b) => b.status === "pending").length,
      routesLive: liveRouteIds.length,
      routesSubmitted: count("submitted"),
      routesToFix: count("changes_requested"),
      routesDraft: count("draft"),
      fareChangesWaiting: routes.filter((r) => r.pending_fare !== null).length,
      upcomingTrips: upcomingCount,
    },
    upcoming,
  });
}
