import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { farePaid, ticketLink, TICKET_CODE } from "@/lib/tickets";

// The ticket behind /t/<code>, the link in the ticket SMS. The random code is
// the key: whoever has the link holds the ticket. No phone number or email
// is returned.
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  if (await isRateLimited(`ticket:${getClientIp(request)}`, 60, 60)) return jsonError("Too many requests. Please try again shortly.", 429);
  const { code } = await params;
  if (!TICKET_CODE.test(code)) return jsonError("Ticket not found", 404);

  const { data: b, error } = await supabaseAdmin
    .from("bookings")
    .select("id, booking_id, name, seats, travel_date, destination, journey_origin, journey_destination, pickup, status, booking_fee_status, fare_status, fare, payment_mode, departure_id, operator_id, boarded_at, service_type")
    .eq("ticket_code", code)
    .maybeSingle();
  if (error) return jsonError("Couldn't load the ticket right now", 500);
  if (!b || b.service_type !== "intercity") return jsonError("Ticket not found", 404);

  const [operatorRes, departureRes, vehicleRes, seatsRes] = await Promise.all([
    b.operator_id ? supabaseAdmin.from("operators").select("display_name").eq("id", b.operator_id).maybeSingle() : Promise.resolve({ data: null }),
    b.departure_id ? supabaseAdmin.from("route_departures").select("departure_time").eq("id", b.departure_id).maybeSingle() : Promise.resolve({ data: null }),
    b.departure_id ? supabaseAdmin.from("departure_vehicles").select("vehicle_id").eq("departure_id", b.departure_id).maybeSingle() : Promise.resolve({ data: null }),
    supabaseAdmin.from("booking_seats").select("seat_label").eq("booking_id", b.id),
  ]);
  const vehicleId = (vehicleRes.data as { vehicle_id?: string } | null)?.vehicle_id;
  const { data: vehicle } = vehicleId
    ? await supabaseAdmin.from("vehicles").select("display_name, make, model, registration_number").eq("id", vehicleId).maybeSingle()
    : { data: null };

  const from = (b.journey_origin as string | null) || String(b.destination ?? "").split(" - ")[0] || null;
  const to = (b.journey_destination as string | null) || String(b.destination ?? "").split(" - ")[1] || null;
  const status = String(b.status ?? "Booked");
  const confirmed = b.booking_fee_status === "paid" || b.payment_mode === "full_upfront";
  const time = (departureRes.data as { departure_time?: string | null } | null)?.departure_time;

  return NextResponse.json(
    {
      success: true,
      ticket: {
        bookingId: b.booking_id,
        link: ticketLink(code),
        name: b.name,
        from,
        to,
        travelDate: b.travel_date,
        departureTime: time ? String(time).slice(0, 5) : null,
        boardingPoint: b.pickup,
        seats: b.seats,
        seatNumbers: ((seatsRes.data ?? []) as { seat_label: string }[]).map((s) => s.seat_label).sort((x, y) => Number(x) - Number(y)),
        operatorName: (operatorRes.data as { display_name?: string } | null)?.display_name ?? null,
        bus: vehicle
          ? { name: vehicle.display_name || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Bus", registration: vehicle.registration_number }
          : null,
        state: ["Cancelled", "Expired"].includes(status) ? status.toLowerCase() : !confirmed ? "unconfirmed" : b.boarded_at ? "boarded" : "valid",
        farePaid: farePaid({ fareStatus: String(b.fare_status ?? "unpaid") }),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
