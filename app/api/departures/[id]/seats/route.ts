import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { isDepartureInPast } from "@/lib/departureSchedule";
import { asSeatLayout, seatLabels } from "@/lib/seatLayout";

// The seat map of one scheduled trip, for the seat picker on the booking
// page. Public, so it returns only the bus's layout and which seat numbers
// are taken — never who took them. A trip whose bus has no layout returns
// layout: null, and the traveller just chooses how many seats.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (await isRateLimited(`seat-map:${getClientIp(request)}`, 120, 60)) {
    return jsonError("Too many requests. Please try again shortly.", 429);
  }
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Trip not found", 404);

  const { data: trip, error } = await supabaseAdmin
    .from("route_departures")
    .select("id, travel_date, departure_time, status")
    .eq("id", id)
    .maybeSingle();
  if (error) return jsonError("Unable to load seats right now", 500);
  if (!trip || trip.status !== "published" || isDepartureInPast(String(trip.travel_date), trip.departure_time as string | null)) {
    return jsonError("Trip not found", 404);
  }

  const { data: rows, error: mapError } = await supabaseAdmin.rpc("departure_seat_map", { p_departure_id: id });
  // Before seat maps existed this function wasn't there; booking still works by seat count.
  if (mapError) return NextResponse.json({ success: true, layout: null, taken: [] });
  const row = (Array.isArray(rows) ? rows[0] : rows) as { layout?: unknown; taken?: unknown } | undefined;
  const layout = asSeatLayout(row?.layout);
  if (!layout) return NextResponse.json({ success: true, layout: null, taken: [] });

  const onBus = new Set(seatLabels(layout));
  const taken = (Array.isArray(row?.taken) ? row.taken : []).map(String).filter((label) => onBus.has(label));
  return NextResponse.json(
    { success: true, layout, taken },
    { headers: { "Cache-Control": "no-store" } }
  );
}
