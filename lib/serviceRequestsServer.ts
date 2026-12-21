import "server-only";

import { randomInt } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendEmail } from "@/lib/resend";
import { sendAdminServiceRequestSms, sendServiceRequestConfirmationSms } from "@/lib/africasTalking";
import { logError } from "@/lib/logger";
import {
  adminAlertSms,
  customerConfirmationSms,
  displayPhone,
  isMalawiNumber,
  referenceFrom,
  requestSummary,
  SERVICE_LABEL,
  type ServiceRequestInput,
} from "@/lib/serviceRequests";

const siteBase = () => (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.travelwithhawkins.com").replace(/\/+$/, "");

// forceLogin=1 (see proxy.ts): the link travels by SMS and email, so it asks
// for the admin password again rather than opening on an unlocked phone.
export const adminRequestLink = (id: string) => `${siteBase()}/admin/requests?id=${id}&forceLogin=1`;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export type SavedRequest = { id: string; reference: string };

/**
 * Saves a request and alerts the admin at once by SMS and email; the
 * customer gets a confirmation (SMS for Malawi numbers, email if given).
 * Alerts are best effort: a failed SMS never loses the request.
 */
export async function createServiceRequest(
  input: ServiceRequestInput,
  source: "web" | "whatsapp",
  whatsappConversationId: string | null = null
): Promise<SavedRequest | null> {
  let saved: SavedRequest | null = null;
  for (let attempt = 0; attempt < 5 && !saved; attempt += 1) {
    const reference = referenceFrom(randomInt(0, 1_000_000) / 1_000_000);
    const { data, error } = await supabaseAdmin
      .from("service_requests")
      .insert({
        reference,
        service: input.service,
        source,
        name: input.name,
        phone: input.phone,
        email: input.email,
        pickup: input.pickup,
        destination: input.destination,
        travel_date: input.travelDate,
        travel_time: input.travelTime,
        as_soon_as_possible: input.asSoonAsPossible,
        passengers: input.passengers,
        bags: input.bags,
        flight_number: input.flightNumber,
        days: input.days,
        with_driver: input.withDriver,
        details: input.details,
        whatsapp_conversation_id: whatsappConversationId,
        status: "new",
      })
      .select("id, reference")
      .maybeSingle();
    if (!error && data) saved = { id: String(data.id), reference: String(data.reference) };
    else if ((error as { code?: string } | null)?.code !== "23505") {
      logError("Couldn't save a service request", { error: error?.message });
      return null;
    }
  }
  if (!saved) return null;
  await alertAdmin(saved, input, source);
  await confirmToCustomer(saved, input, source);
  return saved;
}

async function alertAdmin(saved: SavedRequest, input: ServiceRequestInput, source: "web" | "whatsapp") {
  const link = adminRequestLink(saved.id);
  try {
    await sendAdminServiceRequestSms({ reference: saved.reference, message: adminAlertSms(saved.reference, input, source, link) });
  } catch (error) {
    logError("Service request SMS to admin failed", { reference: saved.reference, error: error instanceof Error ? error.message : "unknown" });
  }

  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail) return;
  const label = SERVICE_LABEL[input.service];
  const rows: [string, string | null][] = [
    ["Name", input.name],
    ["Phone", displayPhone(input.phone)],
    ["Email", input.email],
    ["Request", requestSummary(input)],
    ["Flight", input.flightNumber],
    ["Notes", input.details],
    ["Came from", source === "whatsapp" ? "WhatsApp" : "Website form"],
  ];
  const whatsappNumber = input.phone.replace(/\D/g, "");
  try {
    await sendEmail({
      to: adminEmail,
      subject: `🔔 New ${label.toLowerCase()} request ${saved.reference}: ${input.name}`,
      html: `<div style="font-family:Arial,sans-serif;padding:16px;color:#0D2655">
        <h2 style="margin:0 0 8px">New ${escapeHtml(label.toLowerCase())} request ${escapeHtml(saved.reference)}</h2>
        <p style="margin:0 0 12px;color:#334155">Call the customer back to confirm the driver and price.</p>
        <table style="border-collapse:collapse">${rows
          .filter(([, v]) => v)
          .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${k}</td><td style="padding:4px 0;font-weight:bold">${escapeHtml(String(v))}</td></tr>`)
          .join("")}</table>
        <p style="margin-top:16px">
          <a href="tel:${escapeHtml(input.phone)}" style="background:#0D2655;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;margin-right:8px">Call</a>
          <a href="https://wa.me/${whatsappNumber}" style="background:#25D366;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;margin-right:8px">WhatsApp</a>
          <a href="${link}" style="color:#0D2655">Open in admin</a>
        </p>
      </div>`,
    });
  } catch (error) {
    logError("Service request email to admin failed", { reference: saved.reference, error: error instanceof Error ? error.message : "unknown" });
  }
}

async function confirmToCustomer(saved: SavedRequest, input: ServiceRequestInput, source: "web" | "whatsapp") {
  // On WhatsApp the bot answers in the chat itself.
  if (source === "whatsapp") return;
  if (isMalawiNumber(input.phone)) {
    await sendServiceRequestConfirmationSms({ reference: saved.reference, phone: input.phone, message: customerConfirmationSms(saved.reference, input) }).catch(() => undefined);
  }
  if (input.email) {
    await sendEmail({
      to: input.email,
      subject: `We got your ${SERVICE_LABEL[input.service].toLowerCase()} request (${saved.reference})`,
      html: `<div style="font-family:Arial,sans-serif;padding:16px;color:#0D2655">
        <h2 style="margin:0 0 8px">Thank you, ${escapeHtml(input.name.split(" ")[0] ?? "")}</h2>
        <p>We got your ${escapeHtml(SERVICE_LABEL[input.service].toLowerCase())} request <b>${escapeHtml(saved.reference)}</b>: ${escapeHtml(requestSummary(input))}.</p>
        <p>Our team will contact you shortly on ${escapeHtml(displayPhone(input.phone))} to confirm the driver and price.</p>
        <p style="color:#64748b;font-size:12px">Travel With Hawkins</p>
      </div>`,
    }).catch(() => undefined);
  }
}

/** A WhatsApp customer sends more details: they're added to their open request. */
export async function appendRequestDetails(id: string, message: string): Promise<void> {
  const { data } = await supabaseAdmin.from("service_requests").select("details").eq("id", id).maybeSingle();
  const details = [data?.details, message.replace(/\s+/g, " ").trim()].filter(Boolean).join("\n").slice(-2000);
  await supabaseAdmin.from("service_requests").update({ details, updated_at: new Date().toISOString() }).eq("id", id);
}

/** A request typed on WhatsApp ("I need a taxi from Area 47 to KIA"): saved with the message as its details. */
export async function createWhatsAppServiceRequest(args: {
  service: ServiceRequestInput["service"];
  message: string;
  waId: string;
  contactId: string;
  conversationId: string;
}): Promise<SavedRequest | null> {
  let name = "WhatsApp customer";
  try {
    const { data } = await supabaseAdmin.from("whatsapp_contacts").select("display_name").eq("id", args.contactId).maybeSingle();
    if (data?.display_name?.trim()) name = String(data.display_name).trim().slice(0, 80);
  } catch {}
  const digits = args.waId.replace(/\D/g, "");
  return createServiceRequest(
    {
      service: args.service,
      name,
      phone: `+${digits}`,
      email: null,
      pickup: null,
      destination: null,
      travelDate: null,
      travelTime: null,
      asSoonAsPossible: false,
      passengers: null,
      bags: null,
      flightNumber: null,
      days: null,
      withDriver: null,
      details: args.message.replace(/\s+/g, " ").trim().slice(0, 600),
    },
    "whatsapp",
    args.conversationId
  );
}
