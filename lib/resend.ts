import "server-only";

import { escapeHtml } from "@/lib/escapeHtml";
import { Resend } from "resend";
import type { Attachment } from "resend";

const resendApiKey = process.env.RESEND_API_KEY;
const DEFAULT_FROM_ADDRESS = "Travel With Hawkins <contact@travelwithhawkins.com>";

function safeRecipient(value: string) {
  const domain = value.split("@")[1];
  return domain ? `***@${domain}` : "[redacted]";
}

export const resend = resendApiKey ? new Resend(resendApiKey) : null;

export async function sendEmail({
  to,
  subject,
  html,
  from,
  replyTo,
  attachments,
}: {
  to: string;
  subject: string;
  html: string;
  from?: string;
  replyTo?: string;
  attachments?: Array<{
    content: string | Buffer;
    filename?: string;
    content_type?: string;
  }>;
}) {
  if (!resend) {
    const error = new Error("Resend email skipped because RESEND_API_KEY is not configured.");
    console.error(error.message);
    return { success: false, error };
  }

  const resolvedFrom = from || DEFAULT_FROM_ADDRESS;

  console.log("RESEND EMAIL ATTEMPT:", {
    to: safeRecipient(to),
    subject,
    from: resolvedFrom,
    attachments: attachments?.map((attachment) => attachment.filename),
  });

  try {
    const normalizedAttachments = attachments?.map((attachment) => ({
      content: typeof attachment.content === "string" ? attachment.content : Buffer.from(attachment.content),
      filename: attachment.filename,
      contentType: attachment.content_type,
    })) as Attachment[] | undefined;

    const response = await resend.emails.send({
      from: resolvedFrom,
      to,
      subject,
      html,
      replyTo,
      attachments: normalizedAttachments,
    });

    if (response.error) {
      console.error("Resend email failed:", response.error);
      return { success: false, error: response.error };
    }

    console.log("RESEND EMAIL RESULT:", { success: true, id: response.data?.id });
    return { success: true, data: response };
  } catch (error) {
    console.error("Resend email failed:", error);
    return { success: false, error };
  }
}

// Fires once per referral booking (see app/api/bookings/route.ts) -- the
// ambassador's own copy of "someone just booked using your link", distinct
// from the customer's own booking confirmation email above. Tone matches
// the ambassador-facing application approval/rejection emails in
// app/api/applications/review/route.ts.
export async function sendAmbassadorReferralEmail({
  to,
  ambassadorName,
  customerName,
  destination,
  travelDate,
  commissionAmount,
  bookingId,
}: {
  to: string;
  ambassadorName: string;
  customerName: string;
  destination: string;
  travelDate: string;
  commissionAmount: number;
  bookingId: string;
}) {
  return sendEmail({
    from: DEFAULT_FROM_ADDRESS,
    to,
    subject: "New referral booking - Travel with Hawkins",
    html: `
      <div style="font-family:Arial,sans-serif;padding:18px;">
        <h2 style="color:#0A4D8C;">You've got a new referral! 🎉</h2>

        <p>Hi <strong>${escapeHtml(ambassadorName)}</strong>,</p>

        <p><strong>${escapeHtml(customerName)}</strong> just booked a trip using your referral link.</p>

        <ul>
          <li><b>Destination:</b> ${escapeHtml(destination)}</li>
          <li><b>Travel Date:</b> ${escapeHtml(travelDate)}</li>
          <li><b>Booking ID:</b> ${bookingId}</li>
          <li><b>Your commission:</b> ${commissionAmount > 0 ? `MWK ${commissionAmount.toLocaleString("en-MW")} (pending approval)` : "Pending"}</li>
        </ul>

        <p>You can track this and all your referrals from your ambassador dashboard.</p>

        <hr />

        <p style="font-size:12px;color:gray;">
          Travel with Hawkins - Safe and Reliable Transport
        </p>
      </div>
    `,
  });
}

export async function sendBookingEmail({
  to,
  name,
  destination,
  travelDate,
  seats,
  fare,
}: {
  to: string;
  name: string;
  destination: string;
  travelDate: string;
  seats: number;
  fare?: number;
}) {
  return sendEmail({
    from: DEFAULT_FROM_ADDRESS,
    to,
    subject: "Booking Confirmation - Travel with Hawkins",
    html: `
      <div style="font-family: Arial; padding: 20px;">
        <h2 style="color:#1a0f00;">Booking Confirmed 🚐</h2>

        <p>Hello <b>${escapeHtml(name)}</b>,</p>

        <p>Your booking has been successfully received.</p>

        <h3>Trip Details</h3>
        <ul>
          <li><b>Destination:</b> ${escapeHtml(destination)}</li>
          <li><b>Travel Date:</b> ${escapeHtml(travelDate)}</li>
          <li><b>Seats:</b> ${seats}</li>
          <li><b>Fare:</b> ${fare != null ? `MWK ${fare.toLocaleString("en-MW")}` : "Pending"}</li>
        </ul>

        <p>Status: <b>Pending Confirmation</b></p>

        <hr />

        <p style="font-size:12px;color:gray;">
          Travel with Hawkins - Safe and Reliable Transport
        </p>
      </div>
    `,
  });
}
