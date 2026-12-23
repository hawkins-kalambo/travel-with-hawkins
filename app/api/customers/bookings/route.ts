import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAuthenticatedUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { emailIsProven, provenPhones } from "@/lib/emailOwnership";
import { normalizeBookingRecord } from "@/lib/bookingUtils";

export async function GET(req: NextRequest) {
  try {
    const response = NextResponse.next();
    const authResult = await requireAuthenticatedUser(req, response);

    if (authResult.error || !authResult.user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const url = new URL(req.url);
    const bookingId = url.searchParams.get("bookingId");

    // Every branch must filter to this customer's own bookings — using
    // supabaseAdmin (service role) bypasses RLS, so the ownership check
    // has to happen here. Previously the bookingId branch skipped it
    // entirely, letting any authenticated customer read any booking by
    // supplying another customer's booking ID.
    //
    // user.email is a verified session value, not raw user input, but
    // PostgREST's or= syntax still treats commas/dots/parens in a value as
    // grammar — wrapping it in double quotes (PostgREST's own escape
    // syntax for filter values) keeps it literal regardless.
    //
    // The email only counts once the person has proven it's theirs; a phone
    // counts once they've entered a code sent to it (lib/emailOwnership.ts).
    const [emailProven, phones] = await Promise.all([emailIsProven(authResult.user), provenPhones(authResult.user.id)]);
    const quotedEmail = emailProven && authResult.user.email ? `"${authResult.user.email.replace(/["\\]/g, "\\$&")}"` : null;
    const ownerClause = [
      `customer_id.eq.${authResult.user.id}`,
      ...(quotedEmail ? [`email.eq.${quotedEmail}`] : []),
      ...phones.map((phone) => `phone.eq."${phone}"`),
    ].join(",");

    let query = supabaseAdmin.from("bookings").select("*").or(ownerClause);

    if (bookingId) {
      query = query.eq("booking_id", bookingId);
    }

    query = query.order("created_at", { ascending: false });

    const { data, error } = await query;

    if (error) {
      console.error("Query error:", error);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const bookings = (data ?? []).map((row) =>
      normalizeBookingRecord(row as Record<string, unknown>)
    );

    return NextResponse.json({
      success: true,
      bookings,
      booking: bookingId && bookings.length > 0 ? bookings[0] : null,
    });
  } catch (error) {
    console.error("GET /api/customers/bookings error", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Failed to fetch bookings" },
      { status: 500 }
    );
  }
}
