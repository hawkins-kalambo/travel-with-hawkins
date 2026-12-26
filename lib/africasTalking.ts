import "server-only";

import AfricasTalking from "africastalking";
import { logError, logInfo, logWarn } from "@/lib/logger";
import { maskPhoneNumber, normalizeMalawiPhone } from "@/lib/phoneNumbers";

type SmsRecipient = {
  messageId?: string;
  number?: string;
  status?: string;
  statusCode?: number;
};

type SmsResponse = {
  SMSMessageData?: {
    Message?: string;
    Recipients?: SmsRecipient[];
  };
};

export type SmsNotificationResult = {
  attempted: boolean;
  success: boolean;
  outcome: "sent" | "failed" | "rejected" | "other" | "skipped";
  status: string;
  statusCode?: number;
  messageId?: string;
};

function sanitizeCustomerName(name: string): string {
  const asciiName = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return asciiName.split(" ")[0]?.slice(0, 30) || "there";
}

function safeError(error: unknown): { errorName: string; errorMessage: string } {
  if (!(error instanceof Error)) {
    return { errorName: "UnknownError", errorMessage: "Unknown provider error" };
  }

  return {
    errorName: error.name || "Error",
    errorMessage: error.message.replace(/\s+/g, " ").slice(0, 300),
  };
}

async function deliverSms({
  phone,
  message,
  logLabel,
  logContext,
}: {
  phone: string;
  message: string;
  logLabel: string;
  logContext: Record<string, unknown>;
}): Promise<SmsNotificationResult> {
  const username = process.env.AFRICASTALKING_USERNAME;
  const apiKey = process.env.AFRICASTALKING_API_KEY;
  const maskedDestination = maskPhoneNumber(phone);
  const environment = username?.toLowerCase() === "sandbox" ? "sandbox" : "production";

  logInfo(`${logLabel} configuration checked`, {
    ...logContext,
    usernamePresent: Boolean(username),
    apiKeyPresent: Boolean(apiKey),
    sandboxMode: environment === "sandbox",
  });

  if (!username || !apiKey) {
    logWarn(`${logLabel} skipped because Africa's Talking is not configured`, {
      ...logContext,
      destination: maskedDestination,
    });
    return {
      attempted: false,
      success: false,
      outcome: "skipped",
      status: "not_configured",
    };
  }

  logInfo(`${logLabel} send attempted`, {
    ...logContext,
    destination: maskedDestination,
    environment,
  });

  try {
    const sms = AfricasTalking({ username, apiKey }).SMS;
    const from = process.env.AT_SENDER_ID?.trim() || "HAWKINS";
    const response = (await sms.send({ to: [phone], message, from })) as SmsResponse;
    const recipients = response.SMSMessageData?.Recipients;
    const recipient =
      recipients?.find((item) => !item.number || item.number === phone) ?? recipients?.[0];
    const providerStatus = recipient?.status?.trim() || "unknown";
    const normalizedStatus = providerStatus.toLowerCase();
    const success = normalizedStatus === "success";
    const outcome =
      success
        ? "sent"
        : normalizedStatus === "failed"
          ? "failed"
          : normalizedStatus === "rejected"
            ? "rejected"
            : "other";
    const diagnostic = {
      ...logContext,
      destination: maskedDestination,
      providerStatus,
      providerStatusCode: recipient?.statusCode,
      messageId: recipient?.messageId,
    };

    if (success) {
      logInfo(`${logLabel} accepted by Africa's Talking`, diagnostic);
    } else {
      logWarn(`${logLabel} was not accepted by Africa's Talking`, diagnostic);
    }

    return {
      attempted: true,
      success,
      outcome,
      status: providerStatus,
      statusCode: recipient?.statusCode,
      messageId: recipient?.messageId,
    };
  } catch (error) {
    logError(`${logLabel} delivery request failed`, {
      ...logContext,
      destination: maskedDestination,
      ...safeError(error),
    });
    return {
      attempted: true,
      success: false,
      outcome: "failed",
      status: "request_failed",
    };
  }
}

export async function sendBookingConfirmationSms({
  bookingId,
  name,
  phone,
  payBy,
  bookingFee,
  payUrl,
  seatNumbers,
}: {
  bookingId: string;
  name: string;
  phone: string;
  /** Seat numbers on the bus, when the bus has a seat map. */
  seatNumbers?: string[] | null;
  /** When the unpaid hold ends, already written for Malawi time ("Tue 22 Dec, 14:00"). */
  payBy?: string | null;
  bookingFee?: number | null;
  payUrl?: string | null;
}): Promise<SmsNotificationResult> {
  const firstName = sanitizeCustomerName(name);
  // An unpaid booking says when the seat is held until and where to pay,
  // so the customer doesn't lose it by not knowing (overhaul plan, phase 6).
  const seats = seatNumbers?.length ? ` (seat${seatNumbers.length === 1 ? "" : "s"} ${seatNumbers.join(", ")})` : "";
  const message =
    payBy && payUrl
      ? `Hello ${firstName}, your Travel With Hawkins booking ${bookingId}${seats} is held until ${payBy}. Pay the ${Number(bookingFee) > 0 ? `MWK ${Number(bookingFee).toLocaleString("en-US")} ` : ""}booking fee by then to keep your seat: ${payUrl}`
      : `Hello ${firstName}, your Travel With Hawkins booking request has been received (Booking ID: ${bookingId}${seats}). We will contact you shortly.`;

  return deliverSms({
    phone,
    message,
    logLabel: "Booking SMS",
    logContext: { bookingId },
  });
}

export async function sendBookingJourneyUpdateSms({
  bookingId,
  phone,
  change,
  travelDate,
  cancellationReason,
}: {
  bookingId: string;
  phone: string;
  change: "cancelled" | "rescheduled";
  travelDate?: string;
  cancellationReason?: string;
}): Promise<SmsNotificationResult> {
  const reason = cancellationReason?.replace(/\s+/g, " ").trim().slice(0, 80);
  const message = change === "cancelled"
    ? `Travel With Hawkins booking ${bookingId} was cancelled.${reason ? ` Reason: ${reason}` : ""} Contact support for help.`
    : `Travel With Hawkins booking ${bookingId} was rescheduled to ${travelDate || "a new date"}. Contact support if you need help.`;

  return deliverSms({
    phone,
    message,
    logLabel: "Booking journey update SMS",
    logContext: { bookingId, change },
  });
}

// Shared by every admin-phone alert (live chat handoff, new bookings) --
// there's exactly one fixed recipient (ADMIN_NOTIFICATION_PHONE), so each
// alert function takes no phone param of its own. Returns undefined (never
// throws) when unconfigured/invalid so callers can skip with a consistent
// SmsNotificationResult the same way deliverSms itself skips.
function resolveAdminPhone(logLabel: string): string | undefined {
  const adminPhone = process.env.ADMIN_NOTIFICATION_PHONE;
  if (!adminPhone) {
    logWarn(`${logLabel} skipped because ADMIN_NOTIFICATION_PHONE is not configured`, {});
    return undefined;
  }

  const normalized = normalizeMalawiPhone(adminPhone);
  if (!normalized) {
    logWarn(`${logLabel} skipped because ADMIN_NOTIFICATION_PHONE is not a valid Malawi number`, {
      destination: maskPhoneNumber(adminPhone),
    });
    return undefined;
  }

  return normalized;
}

// Fires once per handoff to a human agent. `channel` names where the customer
// is waiting ("live chat" for website chat, "WhatsApp" for the WhatsApp bot) so
// the on-call admin knows which inbox to open. See lib/websiteChat/adminAlerts.ts
// and lib/whatsapp/agent-alerts.ts.
export async function sendAdminHandoffAlertSms({
  customerName,
  conversationUrl,
  channel = "live chat",
}: {
  customerName?: string;
  conversationUrl: string;
  channel?: string;
}): Promise<SmsNotificationResult> {
  const phone = resolveAdminPhone("Admin handoff alert SMS");
  if (!phone) return { attempted: false, success: false, outcome: "skipped", status: "not_configured" };

  const who = customerName ? sanitizeCustomerName(customerName) : "A customer";
  const message = `Travel with Hawkins: ${who} needs a human agent on ${channel}. ${conversationUrl}`;

  return deliverSms({
    phone,
    message,
    logLabel: "Admin handoff alert SMS",
    logContext: { channel },
  });
}

// Fires once per new booking, alongside the existing admin email and the
// customer's own confirmation SMS (see app/api/bookings/route.ts).
export async function sendAdminBookingAlertSms({
  bookingId,
  name,
  destination,
  travelDate,
  seats,
}: {
  bookingId: string;
  name: string;
  destination: string;
  travelDate: string;
  seats: number;
}): Promise<SmsNotificationResult> {
  const phone = resolveAdminPhone("Admin booking alert SMS");
  if (!phone) return { attempted: false, success: false, outcome: "skipped", status: "not_configured" };

  const firstName = sanitizeCustomerName(name);
  const message = `New booking: ${firstName} to ${destination} on ${travelDate} (${seats} seat${seats === 1 ? "" : "s"}). ID: ${bookingId}.`;

  return deliverSms({
    phone,
    message,
    logLabel: "Admin booking alert SMS",
    logContext: { bookingId },
  });
}

// Fires once per referral booking, to the ambassador's own phone -- not
// ADMIN_NOTIFICATION_PHONE, since each ambassador has a different number.
// Re-normalizes defensively rather than trusting the DB already has it in
// +265 form, same caution lib/selfReferral.ts already takes before
// comparing ambassador phones.
export async function sendAmbassadorReferralAlertSms({
  phone,
  ambassadorName,
  customerName,
  destination,
  commissionAmount,
  bookingId,
}: {
  phone: string | null | undefined;
  ambassadorName?: string | null;
  customerName: string;
  destination: string;
  commissionAmount: number;
  bookingId: string;
}): Promise<SmsNotificationResult> {
  const normalized = normalizeMalawiPhone(phone ?? undefined);
  if (!normalized) {
    logWarn("Ambassador referral alert SMS skipped because the ambassador has no valid phone number on file", {
      bookingId,
      destination: phone ? maskPhoneNumber(phone) : "none",
    });
    return { attempted: false, success: false, outcome: "skipped", status: "not_configured" };
  }

  const firstName = ambassadorName ? sanitizeCustomerName(ambassadorName) : "there";
  const customerFirstName = sanitizeCustomerName(customerName);
  const commissionText = commissionAmount > 0 ? ` You earned MWK ${commissionAmount.toLocaleString("en-MW")}.` : "";
  const message = `Hi ${firstName}, ${customerFirstName} just booked ${destination} using your referral link.${commissionText} Booking ID: ${bookingId}.`;

  return deliverSms({
    phone: normalized,
    message,
    logLabel: "Ambassador referral alert SMS",
    logContext: { bookingId },
  });
}

const BULK_SMS_CHUNK_SIZE = 100;

export type BulkSmsRecipientResult = {
  success: boolean;
  status: string;
  messageId?: string;
};

// Admin-written customer messages (see lib/customerMessages.ts). One provider
// call per chunk of numbers rather than per number, so messaging every
// customer stays inside a single request's time budget. Never throws: a
// failed chunk marks each of its numbers "request_failed".
export async function sendBulkSms({
  phones,
  message,
}: {
  phones: string[];
  message: string;
}): Promise<Map<string, BulkSmsRecipientResult>> {
  const results = new Map<string, BulkSmsRecipientResult>();
  const username = process.env.AFRICASTALKING_USERNAME;
  const apiKey = process.env.AFRICASTALKING_API_KEY;

  if (!username || !apiKey) {
    logWarn("Bulk SMS skipped because Africa's Talking is not configured", { recipients: phones.length });
    for (const phone of phones) results.set(phone, { success: false, status: "not_configured" });
    return results;
  }

  const sms = AfricasTalking({ username, apiKey }).SMS;
  const from = process.env.AT_SENDER_ID?.trim() || "HAWKINS";

  for (let index = 0; index < phones.length; index += BULK_SMS_CHUNK_SIZE) {
    const chunk = phones.slice(index, index + BULK_SMS_CHUNK_SIZE);
    try {
      const response = (await sms.send({ to: chunk, message, from })) as SmsResponse;
      const recipients = response.SMSMessageData?.Recipients ?? [];
      for (const phone of chunk) {
        const recipient = recipients.find((item) => item.number === phone);
        const status = recipient?.status?.trim() || "unknown";
        results.set(phone, { success: status.toLowerCase() === "success", status, messageId: recipient?.messageId });
      }
    } catch (error) {
      logError("Bulk SMS chunk request failed", { recipients: chunk.length, ...safeError(error) });
      for (const phone of chunk) results.set(phone, { success: false, status: "request_failed" });
    }
  }

  return results;
}

export async function sendOtpSms({
  phone,
  otp,
}: {
  phone: string;
  otp: string;
}): Promise<SmsNotificationResult> {
  const message = `Your Travel with Hawkins verification code is ${otp}. It expires in 10 minutes.`;

  return deliverSms({
    phone,
    message,
    logLabel: "OTP SMS",
    logContext: {},
  });
}

// Operator messages: a new message is waiting in the admin's Operator
// messages page. Sent only when no admin has had that page open recently
// (see lib/operatorMessages.ts).
export async function sendAdminOperatorMessageAlertSms({ operatorName, url }: { operatorName: string; url: string }): Promise<SmsNotificationResult> {
  const phone = resolveAdminPhone("Admin operator message alert SMS");
  if (!phone) return { attempted: false, success: false, outcome: "skipped", status: "not_configured" };
  const who = operatorName.replace(/[^A-Za-z0-9' &.-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "An operator";
  return deliverSms({
    phone,
    message: `Travel with Hawkins: new message from ${who}. ${url}`,
    logLabel: "Admin operator message alert SMS",
    logContext: {},
  });
}

// Operator messages: the Travel with Hawkins team wrote to an operator who
// doesn't have the portal open. Goes to the operator's contact phone.
export async function sendOperatorMessageAlertSms({ phone, url }: { phone: string; url: string }): Promise<SmsNotificationResult> {
  const normalized = normalizeMalawiPhone(phone);
  if (!normalized) {
    logWarn("Operator message alert SMS skipped because the contact phone is not a valid Malawi number", { destination: maskPhoneNumber(phone) });
    return { attempted: false, success: false, outcome: "skipped", status: "invalid_phone" };
  }
  return deliverSms({
    phone: normalized,
    message: `Travel with Hawkins sent you a message. Read and reply in your operator portal: ${url}`,
    logLabel: "Operator message alert SMS",
    logContext: {},
  });
}

// Payment reminder for an unpaid booking (lib/paymentReminders.ts writes the text).
export async function sendPaymentReminderSms({ bookingId, phone, message }: { bookingId: string; phone: string; message: string }): Promise<SmsNotificationResult> {
  const normalized = normalizeMalawiPhone(phone);
  if (!normalized) {
    logWarn("Payment reminder SMS skipped because the phone is not a valid Malawi number", { bookingId, destination: maskPhoneNumber(phone) });
    return { attempted: false, success: false, outcome: "skipped", status: "invalid_phone" };
  }
  return deliverSms({ phone: normalized, message, logLabel: "Payment reminder SMS", logContext: { bookingId } });
}

/** The one SMS after a trip asking the traveller to rate the bus company (lib/tripReviewsServer.ts). */
export async function sendReviewRequestSms({ bookingId, phone, message }: { bookingId: string; phone: string; message: string }): Promise<SmsNotificationResult> {
  const normalized = normalizeMalawiPhone(phone);
  if (!normalized) {
    logWarn("Review request SMS skipped because the phone is not a valid Malawi number", { bookingId, destination: maskPhoneNumber(phone) });
    return { attempted: false, success: false, outcome: "skipped", status: "invalid_phone" };
  }
  return deliverSms({ phone: normalized, message, logLabel: "Review request SMS", logContext: { bookingId } });
}

/** The ticket link, sent once the booking fee is paid (lib/ticketsServer.ts). */
export async function sendTicketSms({ bookingId, name, phone, link }: { bookingId: string; name: string; phone: string; link: string }): Promise<SmsNotificationResult> {
  const normalized = normalizeMalawiPhone(phone);
  if (!normalized) {
    logWarn("Ticket SMS skipped because the phone is not a valid Malawi number", { bookingId, destination: maskPhoneNumber(phone) });
    return { attempted: false, success: false, outcome: "skipped", status: "invalid_phone" };
  }
  const first = sanitizeCustomerName(name);
  return deliverSms({
    phone: normalized,
    message: `Hello ${first}, booking ${bookingId} is confirmed. Your ticket: ${link} Show its QR code to the conductor when you board.`,
    logLabel: "Ticket SMS",
    logContext: { bookingId },
  });
}

/** A new taxi / airport / car hire / tour request, to the admin's phone straight away (lib/serviceRequestsServer.ts). */
export async function sendAdminServiceRequestSms({ reference, message }: { reference: string; message: string }): Promise<SmsNotificationResult> {
  const phone = resolveAdminPhone("Admin service request SMS");
  if (!phone) return { attempted: false, success: false, outcome: "skipped", status: "not_configured" };
  return deliverSms({ phone, message, logLabel: "Admin service request SMS", logContext: { reference } });
}

/** "We got your request" to the customer, Malawi numbers only. */
export async function sendServiceRequestConfirmationSms({ reference, phone, message }: { reference: string; phone: string; message: string }): Promise<SmsNotificationResult> {
  const normalized = normalizeMalawiPhone(phone);
  if (!normalized) return { attempted: false, success: false, outcome: "skipped", status: "invalid_phone" };
  return deliverSms({ phone: normalized, message, logLabel: "Service request confirmation SMS", logContext: { reference } });
}

/** Trip reminders and bus company alerts (lib/automaticMessagesServer.ts writes the text and checks the number). */
export async function sendAutomaticSms({ phone, message, context }: { phone: string; message: string; context: Record<string, unknown> }): Promise<SmsNotificationResult> {
  return deliverSms({ phone, message, logLabel: "Automatic SMS", logContext: context });
}
