import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendEmail } from "@/lib/resend";
import { logError } from "@/lib/logger";
import { partnerRespondBy } from "@/lib/visitorBooking";

// Emails for visitor transfers. Best-effort: a failed email never changes a
// payment or a partner's decision — every caller awaits and ignores errors.

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://www.travelwithhawkins.com").replace(/\/+$/, "");

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function malawiTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Africa/Blantyre",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) + " (Malawi time)";
}

type TransferBookingRow = {
  booking_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  destination: string;
  pickup: string | null;
  location: string | null;
  seats: number | null;
  bags: number | null;
  fare: number | null;
  flight_number: string | null;
  pickup_at: string | null;
  fare_paid_at: string | null;
  traveller_country: string | null;
  traveller_notes: string | null;
  payment_mode: string | null;
  partner_status: string | null;
  partner_decline_reason: string | null;
  operator_id: string | null;
};

async function loadTransferBooking(bookingId: string): Promise<TransferBookingRow | null> {
  const { data } = await supabaseAdmin
    .from("bookings")
    .select(
      "booking_id, name, email, phone, destination, pickup, location, seats, bags, fare, flight_number, pickup_at, fare_paid_at, traveller_country, traveller_notes, payment_mode, partner_status, partner_decline_reason, operator_id"
    )
    .eq("booking_id", bookingId)
    .maybeSingle();
  return (data as TransferBookingRow | null) ?? null;
}

async function loadOperator(operatorId: string | null) {
  if (!operatorId) return null;
  const { data } = await supabaseAdmin.from("operators").select("display_name, contact_email, contact_phone").eq("id", operatorId).maybeSingle();
  return data;
}

function tripTable(booking: TransferBookingRow): string {
  const rows: [string, string | number | null][] = [
    ["Booking", booking.booking_id],
    ["Trip", booking.destination.replace(" - ", " → ")],
    ["Pickup", malawiTime(booking.pickup_at)],
    ["Flight", booking.flight_number],
    ["Pickup point", booking.pickup],
    ["Details", booking.location && booking.location !== "Visitor transfer" ? booking.location : null],
    ["Passengers", booking.seats],
    ["Bags", booking.bags],
    ["Notes", booking.traveller_notes],
  ];
  return `<table style="border-collapse:collapse">${rows
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([label, value]) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${label}</td><td style="padding:4px 0"><b>${escapeHtml(value)}</b></td></tr>`)
    .join("")}</table>`;
}

// After the visitor's payment is confirmed: the partner is asked to accept,
// the visitor is told what happens next, and the admin is copied.
export async function notifyVisitorTransferPaid(bookingId: string): Promise<void> {
  try {
    const booking = await loadTransferBooking(bookingId);
    if (!booking || booking.payment_mode !== "full_upfront") return;
    const operator = await loadOperator(booking.operator_id);
    const respondBy = booking.pickup_at ? partnerRespondBy(booking.fare_paid_at ?? new Date(), booking.pickup_at).toISOString() : null;

    if (operator?.contact_email) {
      await sendEmail({
        to: operator.contact_email,
        subject: `New paid transfer ${booking.booking_id} — please accept by ${malawiTime(respondBy)}`,
        html: `<div style="font-family:Arial;padding:20px;line-height:1.6">
          <h2 style="color:#0f3f78">New visitor transfer (paid)</h2>
          <p>Hello <b>${escapeHtml(operator.display_name)}</b>, a visitor has booked and paid for one of your trips.</p>
          ${tripTable(booking)}
          <p><b>Please accept and assign a driver by ${escapeHtml(malawiTime(respondBy))}</b> in your operator portal, or decline it so we can arrange another partner.</p>
          <p><a href="${APP_URL}/operator">Open the operator portal</a></p>
        </div>`,
      });
    }

    if (booking.email) {
      await sendEmail({
        to: booking.email,
        subject: `Booking ${booking.booking_id} received — confirming your driver`,
        html: `<div style="font-family:Arial;padding:20px;line-height:1.6">
          <h2 style="color:#0f3f78">Thank you, ${escapeHtml(booking.name)} — your payment is received</h2>
          <p>We've sent your trip to <b>${escapeHtml(operator?.display_name ?? "our transport partner")}</b>. You'll get another email with your
          <b>driver's name, phone number and vehicle</b> as soon as they confirm — usually within a few hours.</p>
          ${tripTable(booking)}
          <p>If the partner can't do your trip, we'll arrange another partner or refund you in full.</p>
          <p>Questions? Reply to this email or WhatsApp us.</p>
        </div>`,
      });
    }

    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    if (adminEmail) {
      await sendEmail({
        to: adminEmail,
        subject: `Visitor transfer paid: ${booking.booking_id} (${operator?.display_name ?? "partner"})`,
        html: `<div style="font-family:Arial;padding:20px">${tripTable(booking)}<p>Partner must respond by ${escapeHtml(malawiTime(respondBy))}.</p></div>`,
      });
    }
  } catch (error) {
    logError("Visitor transfer paid notifications failed", { bookingId, error: error instanceof Error ? error.message : String(error) });
  }
}

export async function notifyVisitorTransferAccepted(
  bookingId: string,
  driver: { name: string; phone: string | null },
  vehicle: { name: string; registration: string | null } | null
): Promise<void> {
  try {
    const booking = await loadTransferBooking(bookingId);
    if (!booking?.email) return;
    const operator = await loadOperator(booking.operator_id);
    await sendEmail({
      to: booking.email,
      subject: `Your driver is confirmed — ${booking.destination.replace(" - ", " → ")}`,
      html: `<div style="font-family:Arial;padding:20px;line-height:1.6">
        <h2 style="color:#0f3f78">Your transfer is confirmed</h2>
        <p>Hello ${escapeHtml(booking.name)}, <b>${escapeHtml(operator?.display_name ?? "your transport partner")}</b> has confirmed your trip.</p>
        <table style="border-collapse:collapse">
          <tr><td style="padding:4px 12px 4px 0;color:#555">Driver</td><td><b>${escapeHtml(driver.name)}</b></td></tr>
          ${driver.phone ? `<tr><td style="padding:4px 12px 4px 0;color:#555">Driver's phone</td><td><b>${escapeHtml(driver.phone)}</b></td></tr>` : ""}
          ${vehicle ? `<tr><td style="padding:4px 12px 4px 0;color:#555">Vehicle</td><td><b>${escapeHtml(vehicle.name)}${vehicle.registration ? ` (${escapeHtml(vehicle.registration)})` : ""}</b></td></tr>` : ""}
        </table>
        ${tripTable(booking)}
        ${booking.flight_number ? `<p>${escapeHtml(operator?.display_name ?? "Your transport partner")} has your flight number. ${driver.phone ? "Call your driver before you fly to agree where to meet." : "Reply to this email if you want to agree where to meet."}</p>` : ""}
        <p>Have a wonderful time in Malawi!</p>
      </div>`,
    });
  } catch (error) {
    logError("Visitor transfer accepted email failed", { bookingId, error: error instanceof Error ? error.message : String(error) });
  }
}

// Declined or not answered in time: the visitor is reassured, the admin
// must reassign to another partner or refund.
export async function notifyVisitorTransferNeedsAction(bookingId: string, why: "declined" | "timed_out"): Promise<void> {
  try {
    const booking = await loadTransferBooking(bookingId);
    if (!booking) return;
    const operator = await loadOperator(booking.operator_id);

    if (booking.email) {
      await sendEmail({
        to: booking.email,
        subject: `Update on booking ${booking.booking_id}`,
        html: `<div style="font-family:Arial;padding:20px;line-height:1.6">
          <p>Hello ${escapeHtml(booking.name)}, the partner we first chose can't confirm your trip.
          Our team is arranging another trusted driver for you now. If we can't, you'll get a <b>full refund</b>.
          We'll email you again shortly.</p>
          ${tripTable(booking)}
        </div>`,
      });
    }

    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    if (adminEmail) {
      await sendEmail({
        to: adminEmail,
        subject: `ACTION NEEDED: transfer ${booking.booking_id} ${why === "declined" ? "declined" : "not accepted in time"}`,
        html: `<div style="font-family:Arial;padding:20px;line-height:1.6">
          <p><b>${escapeHtml(operator?.display_name ?? "The partner")}</b> ${why === "declined" ? "declined" : "did not accept"} this paid visitor transfer.
          ${booking.partner_decline_reason ? `Reason: ${escapeHtml(booking.partner_decline_reason)}` : ""}</p>
          ${tripTable(booking)}
          <p>Please arrange another partner or refund the visitor in full.</p>
          <p><a href="${APP_URL}/admin/bookings?q=${encodeURIComponent(booking.booking_id)}">Open in admin</a></p>
        </div>`,
      });
    }
  } catch (error) {
    logError("Visitor transfer needs-action notifications failed", { bookingId, error: error instanceof Error ? error.message : String(error) });
  }
}
