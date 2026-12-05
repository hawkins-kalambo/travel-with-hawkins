import assert from "node:assert/strict";
import test from "node:test";
import { daysUntilExpiry, malawiToday, parseExpiryDateInput, planExpiryUpdates, type ExpiryDocument } from "./documentExpiry.ts";

const NOW = new Date("2026-12-05T10:00:00Z");

function doc(overrides: Partial<ExpiryDocument>): ExpiryDocument {
  return {
    id: "d1",
    operator_id: "op-A",
    subject_type: "vehicle",
    subject_id: "veh-1",
    document_type: "insurance",
    status: "verified",
    expires_at: null,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

test("malawiToday uses UTC+2", () => {
  assert.equal(malawiToday(new Date("2026-12-05T22:30:00Z")), "2026-12-06");
  assert.equal(malawiToday(new Date("2026-12-05T21:30:00Z")), "2026-12-05");
});

test("parseExpiryDateInput: empty is allowed (document never expires)", () => {
  assert.deepEqual(parseExpiryDateInput(undefined, NOW), { ok: true, expiresAt: null });
  assert.deepEqual(parseExpiryDateInput("", NOW), { ok: true, expiresAt: null });
});

test("parseExpiryDateInput: stores the end of the expiry day in Malawi time", () => {
  assert.deepEqual(parseExpiryDateInput("2027-03-31", NOW), { ok: true, expiresAt: "2027-03-31T23:59:59+02:00" });
  assert.deepEqual(parseExpiryDateInput("2026-12-05", NOW), { ok: true, expiresAt: "2026-12-05T23:59:59+02:00" });
});

test("parseExpiryDateInput: rejects past, impossible, malformed and absurd dates", () => {
  assert.equal(parseExpiryDateInput("2026-12-04", NOW).ok, false);
  assert.equal(parseExpiryDateInput("2027-02-30", NOW).ok, false);
  assert.equal(parseExpiryDateInput("31/03/2027", NOW).ok, false);
  assert.equal(parseExpiryDateInput("2099-01-01", NOW).ok, false);
});

test("daysUntilExpiry counts whole days, negative once expired", () => {
  assert.equal(daysUntilExpiry(null, NOW), null);
  assert.equal(daysUntilExpiry("2026-12-15T23:59:59+02:00", NOW), 11);
  assert.ok((daysUntilExpiry("2026-12-01T23:59:59+02:00", NOW) ?? 0) < 0);
});

test("planExpiryUpdates: verified within 30 days -> expiring; further out or no date -> unchanged", () => {
  const plan = planExpiryUpdates(
    [
      doc({ id: "soon", expires_at: "2026-12-20T23:59:59+02:00" }),
      doc({ id: "far", subject_id: "veh-2", expires_at: "2027-06-01T23:59:59+02:00" }),
      doc({ id: "never", subject_id: "veh-3", expires_at: null }),
    ],
    NOW
  );
  assert.deepEqual(plan.toExpiring.map((d) => d.id), ["soon"]);
  assert.equal(plan.toExpired.length, 0);
});

test("planExpiryUpdates: past expiry -> expired, from verified or expiring", () => {
  const plan = planExpiryUpdates(
    [
      doc({ id: "a", status: "expiring", expires_at: "2026-12-01T23:59:59+02:00" }),
      doc({ id: "b", subject_id: "veh-2", status: "verified", expires_at: "2026-11-01T23:59:59+02:00" }),
    ],
    NOW
  );
  assert.deepEqual(plan.toExpired.map((d) => d.id).sort(), ["a", "b"]);
});

test("planExpiryUpdates: an already-expiring document is not re-flagged (no repeat emails)", () => {
  const plan = planExpiryUpdates([doc({ status: "expiring", expires_at: "2026-12-20T23:59:59+02:00" })], NOW);
  assert.equal(plan.toExpiring.length, 0);
  assert.equal(plan.toExpired.length, 0);
});

test("planExpiryUpdates: a newer valid verified copy turns the old one into replaced, not expired", () => {
  const plan = planExpiryUpdates(
    [
      doc({ id: "old", status: "expiring", expires_at: "2026-12-01T23:59:59+02:00", created_at: "2025-12-01T00:00:00Z" }),
      doc({ id: "new", status: "verified", expires_at: "2027-12-01T23:59:59+02:00", created_at: "2026-11-20T00:00:00Z" }),
    ],
    NOW
  );
  assert.deepEqual(plan.toReplaced.map((d) => d.id), ["old"]);
  assert.equal(plan.toExpired.length, 0);
});

test("planExpiryUpdates: a newer copy that is only pending does not save the old one", () => {
  const plan = planExpiryUpdates(
    [
      doc({ id: "old", status: "verified", expires_at: "2026-12-01T23:59:59+02:00", created_at: "2025-12-01T00:00:00Z" }),
      doc({ id: "new", status: "pending", expires_at: "2027-12-01T23:59:59+02:00", created_at: "2026-11-20T00:00:00Z" }),
    ],
    NOW
  );
  assert.deepEqual(plan.toExpired.map((d) => d.id), ["old"]);
});

test("planExpiryUpdates: a newer copy for a different vehicle or document type does not count", () => {
  const plan = planExpiryUpdates(
    [
      doc({ id: "old", expires_at: "2026-12-01T23:59:59+02:00", created_at: "2025-12-01T00:00:00Z" }),
      doc({ id: "otherVehicle", subject_id: "veh-9", expires_at: "2027-12-01T23:59:59+02:00", created_at: "2026-11-20T00:00:00Z" }),
      doc({ id: "otherType", document_type: "roadworthiness", expires_at: "2027-12-01T23:59:59+02:00", created_at: "2026-11-20T00:00:00Z" }),
    ],
    NOW
  );
  assert.deepEqual(plan.toExpired.map((d) => d.id), ["old"]);
});

test("planExpiryUpdates ignores pending, rejected, expired and replaced documents", () => {
  const plan = planExpiryUpdates(
    ["pending", "rejected", "expired", "replaced"].map((status, i) =>
      doc({ id: status, subject_id: `veh-${i}`, status, expires_at: "2026-11-01T23:59:59+02:00" })
    ),
    NOW
  );
  assert.equal(plan.toExpiring.length + plan.toExpired.length + plan.toReplaced.length, 0);
});
