// E4/E5/D6: operator compliance-document expiry. Pure functions only (no
// database), so the rules can be unit-tested directly. The daily cron
// (app/api/cron/document-expiry/route.ts) loads rows, asks planExpiryUpdates()
// what should change, and applies it.
//
// Rules agreed 5 Dec 2026 (see the Step 3 slice 5 completion record in
// docs/marketplace-expansion/phase3-gap-and-continuation-plan.md):
// - an expiry date is optional (some papers never expire), never in the past;
// - a verified document turns "expiring" 30 days before it expires;
// - it turns "expired" on its expiry date — unless a newer verified copy of
//   the same document for the same subject is still valid, in which case it
//   is "replaced" instead (no penalty);
// - an expired vehicle document puts the vehicle in "expired_documents"; an
//   expired driver document puts the driver in "expired_licence". Business-
//   level documents only alert the admin — the operator is not paused.

export const EXPIRY_WARNING_DAYS = 30;
const DAY_MS = 86_400_000;
// Malawi is UTC+2 all year (no daylight saving).
const MALAWI_OFFSET_MS = 2 * 60 * 60 * 1000;
const MAX_YEARS_AHEAD = 20;

export type ExpiryDocument = {
  id: string;
  operator_id: string;
  subject_type: string;
  subject_id: string;
  document_type: string;
  status: string;
  expires_at: string | null;
  created_at: string;
};

export type ExpiryPlan = {
  toExpiring: ExpiryDocument[];
  toExpired: ExpiryDocument[];
  toReplaced: ExpiryDocument[];
};

// Today's calendar date in Malawi, as YYYY-MM-DD.
export function malawiToday(now: Date = new Date()): string {
  return new Date(now.getTime() + MALAWI_OFFSET_MS).toISOString().slice(0, 10);
}

// Accepts an optional YYYY-MM-DD from the upload form. A document is valid
// through the whole of its expiry day, Malawi time, so it is stored as
// 23:59:59 on that day (+02:00).
export function parseExpiryDateInput(
  value: unknown,
  now: Date = new Date()
): { ok: true; expiresAt: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") return { ok: true, expiresAt: null };
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { ok: false, error: "Expiry date must be a date (YYYY-MM-DD)" };
  }
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    return { ok: false, error: "Expiry date is not a real date" };
  }
  const today = malawiToday(now);
  if (value < today) return { ok: false, error: "This document has already expired — upload the current one" };
  const maxYear = Number(today.slice(0, 4)) + MAX_YEARS_AHEAD;
  if (year > maxYear) return { ok: false, error: "Expiry date is too far in the future" };
  return { ok: true, expiresAt: `${value}T23:59:59+02:00` };
}

// Whole days until expiry (negative once expired), for display.
export function daysUntilExpiry(expiresAt: string | null, now: Date = new Date()): number | null {
  if (!expiresAt) return null;
  const time = Date.parse(expiresAt);
  if (Number.isNaN(time)) return null;
  return Math.ceil((time - now.getTime()) / DAY_MS);
}

function isStillValid(doc: ExpiryDocument, now: Date): boolean {
  if (!doc.expires_at) return true;
  return Date.parse(doc.expires_at) > now.getTime();
}

// Decides which verified/expiring documents change status today. Only
// "verified" and "expiring" documents are considered — pending ones are
// still with the admin, and rejected/expired/replaced ones are final.
export function planExpiryUpdates(documents: ExpiryDocument[], now: Date = new Date()): ExpiryPlan {
  const plan: ExpiryPlan = { toExpiring: [], toExpired: [], toReplaced: [] };
  const live = documents.filter((doc) => doc.status === "verified" || doc.status === "expiring");
  const warningCutoff = now.getTime() + EXPIRY_WARNING_DAYS * DAY_MS;

  for (const doc of live) {
    if (!doc.expires_at) continue;
    const expiresAt = Date.parse(doc.expires_at);
    if (Number.isNaN(expiresAt) || expiresAt > warningCutoff) continue;

    const hasValidNewerCopy = live.some(
      (other) =>
        other.id !== doc.id &&
        other.operator_id === doc.operator_id &&
        other.subject_type === doc.subject_type &&
        other.subject_id === doc.subject_id &&
        other.document_type === doc.document_type &&
        Date.parse(other.created_at) > Date.parse(doc.created_at) &&
        isStillValid(other, now) &&
        (!other.expires_at || Date.parse(other.expires_at) > expiresAt)
    );

    if (expiresAt <= now.getTime()) {
      if (hasValidNewerCopy) plan.toReplaced.push(doc);
      else plan.toExpired.push(doc);
    } else if (doc.status === "verified" && !hasValidNewerCopy) {
      plan.toExpiring.push(doc);
    }
  }

  return plan;
}
