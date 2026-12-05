import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUniversityOperationsUser } from "@/lib/universityAdminAuth";

// E8: the real capacity of each departure, for the admin Trips page gauge
// (which used to use the global settings.max_seats for every trip). Only
// capacity/status — seat counts are computed on the page from the bookings
// the admin can already see, with the same rule as lib/seatAvailability.ts.
// A scoped university admin only gets departures on routes of their own
// universities.
export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireUniversityOperationsUser(request, response, "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const ids = (new URL(request.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 200);
  if (!ids.length) return NextResponse.json({ success: true, departures: [] });

  const { data, error } = await supabaseAdmin
    .from("route_departures")
    .select("id, capacity, status, travel_date, departure_time, route:routes(university_id)")
    .in("id", ids);
  if (error) return jsonError("Unable to load departures", 500);

  const departures = (data ?? [])
    .filter((row) => {
      if (auth.isGlobal) return true;
      const route = row.route as unknown as { university_id?: string | null } | null;
      return Boolean(route?.university_id && auth.universityIds.includes(route.university_id));
    })
    .map((row) => ({
      id: row.id,
      capacity: row.capacity,
      status: row.status,
      travelDate: row.travel_date,
      departureTime: row.departure_time,
    }));

  return NextResponse.json({ success: true, departures });
}
