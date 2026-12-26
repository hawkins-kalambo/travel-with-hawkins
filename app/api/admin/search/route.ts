import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { bookingState } from "@/lib/adminBooking";
import { bookingRoute } from "@/lib/adminBookingGroups";
import { shortPlace } from "@/lib/ambassadorEarnings";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { malawiToday } from "@/lib/documentExpiry";
import { searchPattern } from "@/lib/adminSearch";
import { requireUniversityOperationsUser } from "@/lib/universityAdminAuth";

type Row = Record<string, unknown>;

// GET ?q=: one box that finds a booking, a request, a bus company or an
// ambassador by name, phone number, email or booking number. Someone who
// looks after one university only finds bookings of that university.
export async function GET(request: NextRequest) {
  const auth = await requireUniversityOperationsUser(request, NextResponse.next(), "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const pattern = searchPattern(new URL(request.url).searchParams.get("q"));
  if (!pattern) return NextResponse.json({ success: true, results: [] });
  const any = (...columns: string[]) => columns.map((column) => `${column}.ilike.${pattern}`).join(",");

  let bookings = supabaseAdmin.from("bookings").select("*").or(any("booking_id", "name", "phone", "email", "student_id")).order("created_at", { ascending: false }).limit(8);
  if (!auth.isGlobal) bookings = bookings.in("university_id", auth.universityIds);
  // Someone who can only look cannot open the other pages, so they are not shown.
  const everything = auth.isGlobal && auth.role !== "viewer";
  const none = Promise.resolve({ data: [] as Row[] });
  const [found, requests, companies, ambassadors] = await Promise.all([
    bookings,
    everything ? supabaseAdmin.from("service_requests").select("id, reference, name, service, status").or(any("reference", "name", "phone")).order("created_at", { ascending: false }).limit(4) : none,
    everything ? supabaseAdmin.from("operators").select("id, display_name, status, is_test").or(any("display_name")).limit(4) : none,
    everything ? supabaseAdmin.from("ambassadors").select("id, full_name, referral_code, status").or(any("full_name", "referral_code", "phone", "email")).limit(4) : none,
  ]);
  const today = malawiToday();
  const results = [
    ...((found.data ?? []) as Row[]).map((row) => {
      const booking = normalizeBookingRecord(row);
      const road = bookingRoute(booking);
      return { kind: "Booking", title: booking.name || "Traveller", note: [booking.bookingId, road.from ? `${shortPlace(road.from)} to ${shortPlace(road.to)}` : shortPlace(road.to)].filter(Boolean).join(", "), state: bookingState(booking, today), href: `/admin/bookings/${encodeURIComponent(String(booking.bookingId))}` };
    }),
    ...((requests.data ?? []) as Row[]).map((row) => ({ kind: "Request", title: String(row.name ?? "Customer"), note: `${row.reference}, ${String(row.service ?? "").replace(/_/g, " ")}`, href: `/admin/requests?id=${row.id}` })),
    ...((companies.data ?? []) as Row[]).map((row) => ({ kind: "Bus company", title: String(row.display_name), note: row.is_test ? "Test company" : row.status === "active" ? "Active" : String(row.status), href: `/admin/operators/${row.id}` })),
    ...((ambassadors.data ?? []) as Row[]).map((row) => ({ kind: "Ambassador", title: String(row.full_name), note: String(row.referral_code ?? ""), href: `/admin/ambassadors/${row.id}` })),
  ];
  return NextResponse.json({ success: true, results }, { headers: { "Cache-Control": "no-store" } });
}
