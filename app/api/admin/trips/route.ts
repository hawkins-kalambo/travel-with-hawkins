import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { logError } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { requireUniversityOperationsUser } from "@/lib/universityAdminAuth";
import { addDays } from "@/lib/adminTrips";
import { loadAdminTrips } from "@/lib/adminTripsServer";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// GET ?from=YYYY-MM-DD&days=7: every trip on those days, for the Trips page
// and the board on Today. Also the next day with a real bus after them, so an
// empty week can say where to look.
export async function GET(request: NextRequest) {
  const auth = await requireUniversityOperationsUser(request, NextResponse.next(), "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const params = new URL(request.url).searchParams;
  const asked = params.get("from") ?? "";
  const from = DAY.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : malawiToday();
  const days = Math.min(31, Math.max(1, Math.floor(Number(params.get("days")) || 7)));
  const to = addDays(from, days - 1);
  try {
    const { trips, companies } = await loadAdminTrips(from, to, auth);
    const test = companies.filter((company) => company.test).map((company) => company.id);
    const next = await supabaseAdmin.from("route_departures").select("travel_date, route:routes(operator_id, university_id)").gt("travel_date", to).in("status", ["published", "closed"]).order("travel_date", { ascending: true }).limit(400);
    const found = ((next.data ?? []) as unknown as { travel_date: string; route: { operator_id: string | null; university_id: string | null } | null }[]).find((row) => row.route && !test.includes(String(row.route.operator_id)) && (auth.isGlobal || auth.universityIds.includes(String(row.route.university_id))));
    return NextResponse.json({ success: true, from, to, trips, companies, nextDay: found?.travel_date ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("Admin trips could not be loaded", { error: error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error) });
    return jsonError("We could not load the trips. Try again.", 500);
  }
}
