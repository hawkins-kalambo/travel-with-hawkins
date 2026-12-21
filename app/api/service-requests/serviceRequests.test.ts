import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../test/support/fakeSupabase.ts";

// A request from the website: saved, the admin gets an SMS and an email at
// once, the customer gets a confirmation; the admin then works it.

let db: FakeDb;
const adminSms: string[] = [];
const customerSms: string[] = [];
const emails: { to: string; subject: string }[] = [];
const adminAuth = { authorized: true, user: { id: "u-admin" }, role: "super_admin" };

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });
mock.module("@/lib/documentExpiry", { exports: { malawiToday: () => "2026-12-21" } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => adminAuth } });
mock.module("@/lib/resend", { exports: { sendEmail: async (e: { to: string; subject: string }) => { emails.push(e); return { success: true }; } } });
mock.module("@/lib/africasTalking", {
  exports: {
    sendAdminServiceRequestSms: async ({ message }: { message: string }) => { adminSms.push(message); return { success: true }; },
    sendServiceRequestConfirmationSms: async ({ message }: { message: string }) => { customerSms.push(message); return { success: true }; },
  },
});

process.env.ADMIN_NOTIFICATION_EMAIL = "admin@travelwithhawkins.com";
const { POST } = await import("./route.ts");
const admin = await import("../admin/service-requests/route.ts");

const post = (body: unknown) => POST(new Request("https://x/y", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) as never);

beforeEach(() => {
  adminSms.length = 0;
  customerSms.length = 0;
  emails.length = 0;
  db = createFakeDb({ service_requests: [], audit_logs: [] }, { service_requests: [["reference"]] });
});

test("a taxi request is saved and the admin is told at once by SMS and email", async () => {
  const res = await post({ service: "taxi", name: "Grace Banda", phone: "0991234567", email: "grace@example.com", pickup: "Area 47", destination: "Old Town", travelDate: "2026-12-22", travelTime: "06:30", passengers: 2 });
  const body = await res.json();
  assert.equal(res.status, 201, JSON.stringify(body));
  assert.match(body.reference, /^RQ-\d{4,5}$/);

  const row = db.tables.service_requests[0];
  assert.equal(row.service, "taxi");
  assert.equal(row.status ?? "new", "new");
  assert.equal(row.phone, "+265991234567");

  assert.equal(adminSms.length, 1);
  assert.match(adminSms[0], new RegExp(`New taxi request ${body.reference}: Grace Banda 0991 234 567\\. Area 47 → Old Town`));
  assert.match(adminSms[0], /\/admin\/requests\?id=/);
  assert.equal(emails.find((e) => e.to === "admin@travelwithhawkins.com")?.subject.includes(body.reference), true);
  assert.equal(customerSms.length, 1);
  assert.ok(emails.some((e) => e.to === "grace@example.com"), "the customer's email gets a confirmation too");
});

test("a visitor abroad gets no SMS (foreign number) but the admin is still alerted", async () => {
  const res = await post({ service: "airport_pickup", name: "Anna Smith", phone: "+44 7700 900123", pickup: "Kamuzu International Airport (LLW), Lilongwe", destination: "Latitude 13", travelDate: "2026-12-28", travelTime: "14:05", flightNumber: "ET877" });
  assert.equal(res.status, 201);
  assert.equal(adminSms.length, 1);
  assert.equal(customerSms.length, 0);
});

test("a bad request is refused before anything is saved or sent", async () => {
  const res = await post({ service: "taxi", name: "G", phone: "0991234567" });
  assert.equal(res.status, 400);
  assert.equal(db.tables.service_requests.length, 0);
  assert.equal(adminSms.length, 0);
});

test("the admin lists open requests and marks them", async () => {
  await post({ service: "car_hire", name: "Peter Mwale", phone: "0881234567", pickup: "Mzuzu City", travelDate: "2026-12-24", days: 3, withDriver: true });
  const list = await (await admin.GET(new Request("https://x/y") as never)).json();
  assert.equal(list.requests.length, 1);
  assert.equal(list.counts.new, 1);
  const id = list.requests[0].id;

  const patch = (body: unknown) => admin.PATCH(new Request("https://x/y", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) as never);
  assert.equal((await patch({ id, status: "contacted", note: "Quoted 90,000 a day" })).status, 200);
  assert.equal(db.tables.service_requests[0].status, "contacted");
  assert.equal(db.tables.service_requests[0].handled_by, "u-admin");
  assert.equal(db.tables.service_requests[0].admin_note, "Quoted 90,000 a day");
  assert.equal((await patch({ id, status: "booked" })).status, 200);
  const open = await (await admin.GET(new Request("https://x/y?status=open") as never)).json();
  assert.equal(open.requests.length, 0, "booked requests leave the follow-up list");
  assert.equal((await patch({ id, status: "lost" })).status, 400);
  assert.equal(db.tables.audit_logs.length, 2);
});
