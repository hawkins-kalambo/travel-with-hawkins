import assert from "node:assert/strict";
import test from "node:test";

import { statusRows } from "./statusRows.ts";

const find = (rows: ReturnType<typeof statusRows>, label: string) => rows.find((r) => r.label === label);

test("reads a healthy unverified number", () => {
  const rows = statusRows(
    { verified_name: "Travel with Hawkins", name_status: "APPROVED", quality_rating: "GREEN", messaging_limit_tier: "TIER_1K", is_official_business_account: false },
    { business_verification_status: "not_verified" },
  );
  assert.equal(find(rows, "Display name")?.value, "Approved");
  assert.equal(find(rows, "Business verification")?.value, "❌ Not verified");
  assert.equal(find(rows, "Green tick")?.value, "No");
  assert.equal(find(rows, "Messaging limit")?.value, "1,000 people a day");
});

test("says when verification isn't visible to the token", () => {
  const rows = statusRows({ name_status: "PENDING_REVIEW" }, null);
  assert.equal(find(rows, "Business verification")?.value, "Not shown to this token");
  assert.equal(find(rows, "Display name")?.value, "In review");
});

test("flags problems", () => {
  const rows = statusRows({ name_status: "DECLINED", quality_rating: "RED" }, { business_verification_status: "verified" });
  assert.equal(find(rows, "Display name")?.tone, "bad");
  assert.equal(find(rows, "Quality")?.tone, "bad");
  assert.equal(find(rows, "Business verification")?.value, "✅ Verified");
});
