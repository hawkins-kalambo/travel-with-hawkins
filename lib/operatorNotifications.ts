import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendEmail } from "@/lib/resend";
import { logError } from "@/lib/logger";
import { recordSystemMessage } from "@/lib/operatorMessages";

type OperatorContact = { display_name: string; contact_email: string | null };

async function loadOperatorContact(operatorId: string): Promise<OperatorContact | null> {
  const { data, error } = await supabaseAdmin.from("operators").select("display_name, contact_email").eq("id", operatorId).maybeSingle();
  if (error || !data) return null;
  return data;
}

// Best-effort only — a failed notification must never block the admin
// action that triggered it (pausing an operator, filing an incident), so
// every call site awaits this but ignores its return value.
export async function notifyOperatorOfStatusChange(operatorId: string, nextStatus: string, reason?: string | null): Promise<void> {
  await recordSystemMessage(operatorId, `Your operator account is now ${nextStatus.replace(/_/g, " ")}.${reason ? ` Reason: ${reason}` : ""}`);
  const operator = await loadOperatorContact(operatorId);
  if (!operator?.contact_email) return;

  try {
    await sendEmail({
      to: operator.contact_email,
      subject: `Your Travel With Hawkins operator account status changed to "${nextStatus}"`,
      html: `
        <div style="font-family: Arial; padding: 20px;">
          <h2 style="color:#1a0f00;">Operator account status update</h2>
          <p>Hello <b>${escapeHtml(operator.display_name)}</b>,</p>
          <p>Your operator account status was changed to <b>${nextStatus}</b>.</p>
          ${reason ? `<p><b>Reason:</b> ${escapeHtml(reason)}</p>` : ""}
          <p>If you have questions, please contact Travel With Hawkins support.</p>
        </div>
      `,
    });
  } catch (error) {
    logError("Failed to send operator status-change notification", { operatorId, nextStatus, error: error instanceof Error ? error.message : String(error) });
  }
}

export async function notifyOperatorOfIncident(operatorId: string, incident: { case_number: string; severity: string; title: string }): Promise<void> {
  await recordSystemMessage(operatorId, `Incident ${incident.case_number} (${incident.severity}) was filed: ${incident.title}. Reply here if you have details to add.`);
  const operator = await loadOperatorContact(operatorId);
  if (!operator?.contact_email) return;

  try {
    await sendEmail({
      to: operator.contact_email,
      subject: `Incident ${incident.case_number} filed against your operator account (${incident.severity})`,
      html: `
        <div style="font-family: Arial; padding: 20px;">
          <h2 style="color:#1a0f00;">Incident filed</h2>
          <p>Hello <b>${escapeHtml(operator.display_name)}</b>,</p>
          <p>An incident has been opened involving your operator account.</p>
          <ul>
            <li><b>Case number:</b> ${incident.case_number}</li>
            <li><b>Severity:</b> ${incident.severity}</li>
            <li><b>Title:</b> ${escapeHtml(incident.title)}</li>
          </ul>
          <p>Travel With Hawkins support will follow up with you directly.</p>
        </div>
      `,
    });
  } catch (error) {
    logError("Failed to send operator incident notification", { operatorId, caseNumber: incident.case_number, error: error instanceof Error ? error.message : String(error) });
  }
}

export type DocumentExpiryNotice = {
  documentType: string;
  subjectType: string;
  subjectLabel: string;
  expiresAt: string;
  state: "expiring" | "expired";
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character] ?? character);
}

function describeNotice(notice: DocumentExpiryNotice): string {
  const date = notice.expiresAt.slice(0, 10);
  const what = `${notice.documentType.replace(/_/g, " ")} (${notice.subjectLabel})`;
  return notice.state === "expired"
    ? `<li><b>EXPIRED</b> on ${escapeHtml(date)}: ${escapeHtml(what)}</li>`
    : `<li>Expires on <b>${escapeHtml(date)}</b>: ${escapeHtml(what)}</li>`;
}

// E4: tells an operator which of their documents are about to expire or
// have expired (sent once per state change by the daily document-expiry
// cron, never repeated daily). Best-effort, like the other notifications.
export async function notifyOperatorOfDocumentExpiry(operatorId: string, notices: DocumentExpiryNotice[]): Promise<void> {
  if (!notices.length) return;
  const operator = await loadOperatorContact(operatorId);
  if (!operator?.contact_email) return;

  const anyExpired = notices.some((notice) => notice.state === "expired");
  try {
    await sendEmail({
      to: operator.contact_email,
      subject: anyExpired
        ? "Action needed: some of your documents have expired"
        : "Reminder: some of your documents expire soon",
      html: `
        <div style="font-family: Arial; padding: 20px; line-height: 1.6;">
          <h2 style="color:#1a0f00;">Document expiry ${anyExpired ? "notice" : "reminder"}</h2>
          <p>Hello <b>${escapeHtml(operator.display_name)}</b>,</p>
          <ul>${notices.map(describeNotice).join("")}</ul>
          ${anyExpired ? "<p>A vehicle or driver with an expired document is put on hold until a valid replacement is uploaded and checked by Travel With Hawkins.</p>" : ""}
          <p>Please upload the renewed document from your operator dashboard.</p>
        </div>
      `,
    });
  } catch (error) {
    logError("Failed to send document-expiry notification", { operatorId, error: error instanceof Error ? error.message : String(error) });
  }
}

// E4: daily summary for the Hawkins team of every document that changed
// state, including business-level documents (which never auto-pause the
// operator — an admin decides).
export async function notifyAdminOfDocumentExpiry(
  summary: { operatorName: string; notices: DocumentExpiryNotice[] }[],
  holds: { vehicles: number; drivers: number }
): Promise<void> {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !summary.length) return;
  try {
    await sendEmail({
      to: adminEmail,
      subject: `Operator documents: ${summary.reduce((n, s) => n + s.notices.length, 0)} expiring or expired`,
      html: `
        <div style="font-family: Arial; padding: 20px; line-height: 1.6;">
          <h2 style="color:#0f3f78;">Operator document expiry summary</h2>
          <p>Put on hold today: <b>${holds.vehicles}</b> vehicle(s), <b>${holds.drivers}</b> driver(s).</p>
          ${summary
            .map((entry) => `<h3>${escapeHtml(entry.operatorName)}</h3><ul>${entry.notices.map(describeNotice).join("")}</ul>`)
            .join("")}
          <p>Expired business-level documents do not pause the operator automatically — review them in the admin Operators page.</p>
        </div>
      `,
    });
  } catch (error) {
    logError("Failed to send admin document-expiry summary", { error: error instanceof Error ? error.message : String(error) });
  }
}

// A route the operator sent for review was approved, or sent back with the
// admin's note. Best-effort, like the others.
export async function notifyOperatorOfRouteReview(
  operatorId: string,
  review: { routeLabel: string; approved: boolean; kind: "route" | "stops" | "fare"; note?: string | null; routeId?: string }
): Promise<void> {
  const entry =
    review.kind === "fare"
      ? review.approved ? `New fare approved for ${review.routeLabel}.` : `Fare change for ${review.routeLabel} not approved.`
      : review.kind === "stops"
      ? review.approved ? `New stops and prices for ${review.routeLabel} are on sale.` : `New stops and prices for ${review.routeLabel} need a change.`
      : review.approved ? `${review.routeLabel} approved and on sale. You can now add trips in Timetable.` : `${review.routeLabel} needs a change before it can go on sale.`;
  await recordSystemMessage(
    operatorId,
    review.note ? `${entry}\nNote: ${review.note}` : entry,
    review.routeId ? { kind: "route", id: review.routeId, label: review.routeLabel } : null
  );
  const operator = await loadOperatorContact(operatorId);
  if (!operator?.contact_email) return;
  const what = review.kind === "fare" ? "fare change" : review.kind === "stops" ? "change of stops and prices for" : "route";
  const outcome = review.approved ? "approved" : "needs a change";
  try {
    await sendEmail({
      to: operator.contact_email,
      subject: `Your ${what} ${review.routeLabel} ${outcome}`,
      html: `
        <div style="font-family: Arial; padding: 20px;">
          <h2 style="color:#0D2655;">${review.approved ? "Approved" : "A change is needed"}</h2>
          <p>Hello <b>${escapeHtml(operator.display_name)}</b>,</p>
          <p>Your ${what} <b>${escapeHtml(review.routeLabel)}</b> ${outcome}.</p>
          ${review.note ? `<p><b>Note from Travel with Hawkins:</b> ${escapeHtml(review.note)}</p>` : ""}
          <p>${review.approved && review.kind === "route" ? "You can now add trips to it in your operator portal under Timetable." : "Open your operator portal to see it."}</p>
        </div>
      `,
    });
  } catch (error) {
    logError("Failed to send route review notification", { operatorId, error: error instanceof Error ? error.message : String(error) });
  }
}
