import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendTicketSms as deliverTicketSms } from "@/lib/africasTalking";
import { ticketLink } from "@/lib/tickets";
import { logError } from "@/lib/logger";

/**
 * Texts the traveller their ticket link once the booking fee is paid (bus
 * bookings only). Best effort: a failure never affects the payment.
 */
export async function sendTicketSmsForBooking(bookingId: string): Promise<void> {
  try {
    const { data } = await supabaseAdmin
      .from("bookings")
      .select("booking_id, name, phone, ticket_code, service_type, booking_fee_status")
      .eq("booking_id", bookingId)
      .maybeSingle();
    if (!data?.ticket_code || data.service_type !== "intercity" || data.booking_fee_status !== "paid" || !data.phone) return;
    await deliverTicketSms({
      bookingId: String(data.booking_id),
      name: (data.name as string | null) ?? "",
      phone: String(data.phone),
      link: ticketLink(String(data.ticket_code)),
    });
  } catch (error) {
    logError("Ticket SMS failed", { bookingId, error: error instanceof Error ? error.message : "unknown" });
  }
}
