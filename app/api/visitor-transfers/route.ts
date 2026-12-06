import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { createVisitorTransferBooking, getUsdExchangeRate, listVisitorTransfers } from "@/lib/visitorTransfers";
import { initiatePayChanguPayment } from "@/lib/payments/payment-service";

export const runtime = "nodejs";

// Public: airport pickups, drop-offs and tourist trips visitors can book.
export async function GET(request: NextRequest) {
  if (!(await isFeatureEnabled("taxi_enabled"))) return NextResponse.json({ success: true, transfers: [], usdRate: null });
  const params = request.nextUrl.searchParams;
  try {
    const [transfers, usdRate] = await Promise.all([
      listVisitorTransfers({ kind: params.get("kind") ?? undefined, placeCode: params.get("place") ?? undefined }),
      getUsdExchangeRate(),
    ]);
    return NextResponse.json({ success: true, transfers, usdRate });
  } catch (error) {
    console.error("Failed to list visitor transfers", error);
    return jsonError("Unable to load trips right now", 500);
  }
}

// Book a transfer and start the payment: returns the PayChangu checkout
// link for the whole price (card or mobile money). Unpaid bookings are
// released after an hour.
export async function POST(request: NextRequest) {
  if (!(await isFeatureEnabled("taxi_enabled"))) return jsonError("Transfers aren't available right now", 503);

  const ip = getClientIp(request);
  if (await isRateLimited(`visitor-transfer:${ip}`, 600, 8)) return jsonError("Too many booking attempts. Please wait a few minutes.", 429);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const created = await createVisitorTransferBooking(body);
  if (!created.ok) return jsonError(created.error, created.status);

  const payment = await initiatePayChanguPayment({ bookingId: created.bookingId, contact: created.email, paymentType: "transport_fare" });
  if (payment.outcome !== "initialized") {
    // The booking is kept (it expires unpaid); the traveller can retry payment.
    console.error("Visitor transfer payment could not start", { bookingId: created.bookingId, reason: payment.reason });
    return NextResponse.json(
      { success: false, bookingId: created.bookingId, error: "Your booking is saved, but the payment page couldn't open. Please try again in a moment." },
      { status: 502 }
    );
  }

  return NextResponse.json({ success: true, bookingId: created.bookingId, checkoutUrl: payment.checkoutUrl, amount: payment.amount });
}
