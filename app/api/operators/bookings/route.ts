import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { routeEnds, type NamedRoute } from "@/lib/routeNames";

// D14 (operator bookings view) — read-only. operator_id is set on every
// booking's insert path (app/api/bookings/route.ts), including the
// free-text/legacy fallback via resolveDefaultOperatorId(), so a strict
// .eq("operator_id", ...) filter works uniformly across intercity/taxi/
// car_hire. Mirrors app/api/admin/bookings/route.ts's own GET shape
// (select *, order by created_at desc, normalizeBookingRecord per row) so
// a future richer operator UI can reuse the same display components.
export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { data, error } = await supabaseAdmin
    .from("bookings")
    .select("*")
    .eq("operator_id", auth.operatorId)
    .order("created_at", { ascending: false });

  if (error) return jsonError("Unable to load bookings", 500);

  // The bus's own route: a passenger may only travel part of it, so a trip
  // can't be named after one of its bookings.
  const routeIds = [...new Set((data ?? []).filter((row) => row.departure_id && row.route_id).map((row) => String(row.route_id)))];
  const { data: routeRows } = routeIds.length
    ? await supabaseAdmin.from("routes").select("id, origin_district, destination_district, direction, university:universities(name)").in("id", routeIds)
    : { data: [] };
  const routeNames = new Map(
    (routeRows ?? []).map((route) => {
      const { from, to } = routeEnds(route as NamedRoute);
      return [String(route.id), `${from} - ${to}`];
    })
  );

  const bookings = (data ?? []).map((row) => ({
    ...normalizeBookingRecord(row as Record<string, unknown>),
    routeName: routeNames.get(String(row.route_id)) ?? null,
  }));

  return NextResponse.json({ success: true, bookings });
}
