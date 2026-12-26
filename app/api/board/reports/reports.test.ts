import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

// The monthly report from the job to the board: who is told and when, what
// is kept, and who can open what.

let db: FakeDb;
let signedIn: { id: string } | null = null;
let isAdmin = false;
let emailWorks = true;
const emails: { to: string; subject: string; html: string }[] = [];

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t), rpc: async (_: string, args: { p_name: string; p_token: string }) => ({ data: args.p_name === "board-reports" && args.p_token === "a".repeat(64), error: null }) } } });
mock.module("@/lib/supabaseServer", {
  exports: {
    requireAuthenticatedUser: async () => ({ user: signedIn, error: null }),
    requireAdminUser: async () => (isAdmin ? { authorized: true, user: { id: "admin-1" }, role: "super_admin" } : { authorized: false, error: "Admin access required" }),
    createSupabaseServerClient: () => ({}),
  },
});
mock.module("@/lib/emailOwnership", { exports: { emailIsProven: async () => true } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/resend", { exports: { sendEmail: async (m: { to: string; subject: string; html: string }) => { if (emailWorks) emails.push(m); return { success: emailWorks }; } } });

const cron = await import("../../cron/board-reports/route.ts");
const list = await import("./route.ts");
const files = await import("./[month]/[file]/route.ts");
const admin = await import("../../admin/board/reports/route.ts");

const at = (time: string) => mock.timers.setTime(Date.parse(time));
mock.timers.enable({ apis: ["Date"] });

const booking = (id: string, day: string) => ({ id, booking_id: id, phone: "+265990000001", seats: 2, status: "Confirmed", destination: "Mzuzu City - Karonga", booking_fee_amount: 10000, booking_fee_status: "paid", booking_fee_paid_at: `${day}T08:00:00Z`, operator_id: "real", is_test: false, created_at: `${day}T07:00:00` });
beforeEach(() => {
  signedIn = null; isAdmin = false; emailWorks = true; emails.length = 0;
  process.env.ADMIN_NOTIFICATION_EMAIL = "team@example.com";
  db = createFakeDb(
    {
      board_advisors: [{ id: "a1", email: "nkhoma@example.com", full_name: "Mrs T. Nkhoma", status: "active", user_id: "user-1", promise_accepted_at: "2027-01-02T08:00:00Z" }, { id: "a2", email: "gone@example.com", full_name: "Gone", status: "removed", user_id: "user-2", promise_accepted_at: "2027-01-02T08:00:00Z" }],
      operators: [{ id: "real", status: "active", is_test: false }], bookings: [booking("B1", "2027-01-10")], profiles: [{ id: "admin-1", full_name: "Hawkins Kalambo" }], board_reports: [], audit_logs: [],
    },
    {},
    { board_reports: { status: "draft", on_hold: false, costs: [], comment: null, comment_by: null, data: null, told_team_at: null, sent_at: null, emailed_count: null } }
  );
});

const run = async (time: string) => { at(time); return (await (await cron.GET(new Request("https://x.test", { headers: { "x-scheduler-token": "a".repeat(64) } }) as never)).json()) as Record<string, unknown>; };
const open = (month: string, file: string) => files.GET(new Request("https://x.test") as never, { params: Promise.resolve({ month, file }) });
const act = async (body: unknown) => admin.POST(new Request("https://x.test", { method: "POST", body: JSON.stringify(body) }) as never);
const row = () => db.tables.board_reports[0];

test("only the scheduler can start the job", async () => {
  assert.equal((await cron.GET(new Request("https://x.test") as never)).status, 401);
  assert.equal((await cron.GET(new Request("https://x.test", { headers: { "x-scheduler-token": "b".repeat(64) } }) as never)).status, 401);
});

test("nothing happens before the first month has ended", async () => {
  assert.equal((await run("2027-01-03T05:00:00Z")).did, "nothing");
  assert.equal(db.tables.board_reports.length, 0);
});

test("the team hears on the 1st, the board gets it on the 3rd, each once", async () => {
  assert.equal((await run("2027-02-01T05:00:00Z")).did, "told the team");
  assert.deepEqual(emails.map((e) => e.to), ["team@example.com"]);
  assert.match(emails[0].html, /Wednesday,? 3 February 2027/);
  assert.equal((await run("2027-02-01T06:00:00Z")).did, "nothing");
  assert.equal((await run("2027-02-02T05:00:00Z")).did, "nothing");
  const sent = await run("2027-02-03T05:00:00Z");
  assert.deepEqual([sent.did, sent.emailed], ["sent", 1]);
  assert.deepEqual(emails.map((e) => e.to), ["team@example.com", "nkhoma@example.com"]);
  assert.match(emails[1].html, /2 seats paid in our first month/);
  assert.equal((await run("2027-02-03T06:00:00Z")).did, "nothing");
  assert.equal(emails.length, 2);
});

test("a late start still gives the team a day, and hold stops it", async () => {
  assert.equal((await run("2027-02-05T05:00:00Z")).did, "told the team");
  assert.equal((await run("2027-02-05T07:00:00Z")).did, "nothing");
  isAdmin = true;
  await act({ action: "hold", month: "2027-01", onHold: true });
  assert.equal((await run("2027-02-06T05:00:00Z")).did, "nothing");
  await act({ action: "hold", month: "2027-01", onHold: false });
  assert.equal((await run("2027-02-06T06:00:00Z")).did, "sent");
});

test("when the emails fail, the report stays and the next run tries them again", async () => {
  await run("2027-02-01T05:00:00Z");
  emailWorks = false;
  assert.deepEqual([(await run("2027-02-03T05:00:00Z")).emailed, row().status], [0, "sent"]);
  emailWorks = true;
  assert.deepEqual([(await run("2027-02-03T06:00:00Z")).did, emails.at(-1)?.to], ["emailed again", "nkhoma@example.com"]);
  assert.equal((await run("2027-02-03T07:00:00Z")).did, "nothing");
});

test("a sent report never changes, and holds no names", async () => {
  await run("2027-02-01T05:00:00Z");
  await run("2027-02-03T05:00:00Z");
  const kept = JSON.stringify(row().data);
  db.tables.bookings.push(booking("B2", "2027-01-20"));
  isAdmin = true;
  assert.equal((await act({ action: "comment", month: "2027-01", comment: "Too late" })).status, 409);
  assert.equal((await act({ action: "send", month: "2027-01" })).status, 409);
  await run("2027-02-04T05:00:00Z");
  assert.equal(JSON.stringify(row().data), kept);
  assert.doesNotMatch(kept, /990000001|B1|Nkhoma/);
});

test("advisors open sent reports only; opening one marks it as read", async () => {
  await run("2027-02-01T05:00:00Z");
  assert.equal((await open("2027-01", "report.pdf")).status, 307, "signed out: to the sign-in page");
  signedIn = { id: "user-1" };
  assert.equal((await open("2027-01", "report.pdf")).status, 404, "not sent yet");
  await run("2027-02-03T05:00:00Z");
  const first = (await (await list.GET(new Request("https://x.test") as never)).json()) as { reports: { month: string; read: boolean; headline: string; totalIn: number }[] };
  assert.deepEqual(first.reports.map((r) => [r.month, r.read, r.headline, r.totalIn]), [["2027-01", false, "2 seats paid in our first month", 10000]]);

  const pdf = await open("2027-01", "report.pdf");
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  assert.match(pdf.headers.get("content-disposition") ?? "", /^inline; filename="Travel with Hawkins - Monthly report January 2027\.pdf"$/);
  for (const name of ["financial.xlsx", "progress.xlsx"]) {
    const excel = await open("2027-01", name);
    assert.equal(Buffer.from(await excel.arrayBuffer()).subarray(0, 2).toString(), "PK");
    assert.match(excel.headers.get("content-disposition") ?? "", /^attachment/);
  }
  assert.deepEqual(db.tables.board_report_reads.map((r) => [r.month, r.advisor_id]), [["2027-01", "a1"]]);
  assert.deepEqual([(await open("2027-01", "constructor")).status, (await open("nope", "report.pdf")).status], [404, 404]);
  signedIn = { id: "user-2" };
  assert.equal((await open("2027-01", "report.pdf")).status, 403, "removed from the board");
  assert.equal((await list.GET(new Request("https://x.test") as never)).status, 403);
});

test("the founders check it, comment, add costs and can send it early", async () => {
  at("2027-02-01T10:00:00Z");
  assert.equal((await act({ action: "send", month: "2027-01" })).status, 403);
  isAdmin = true;
  assert.equal((await open("2027-01", "report.pdf")).status, 200, "admins can open the one that is waiting");
  assert.equal((await open("2027-02", "report.pdf")).status, 404, "but not a month that has not ended");
  assert.equal((await act({ action: "comment", month: "2027-01", comment: "Our first month." })).status, 200);
  assert.equal((await act({ action: "costs", month: "2027-01", costs: [{ name: "Internet", amount: 4000 }] })).status, 200);
  assert.equal((await act({ action: "costs", month: "2026-12", costs: [] })).status, 400);
  const before = (await (await admin.GET(new Request("https://x.test") as never)).json()) as { waiting: { headline: string; commentBy: string }; next: { sendsOn: string } };
  assert.deepEqual([before.waiting.headline, before.waiting.commentBy, before.next.sendsOn], ["2 seats paid in our first month", "Hawkins Kalambo", "2027-02-03"]);

  assert.deepEqual(await (await act({ action: "send", month: "2027-01" })).json(), { success: true, emailed: 1 });
  const data = row().data as { comment: { body: string }; costs: { byMonth: Record<string, number> }[] };
  assert.deepEqual([data.comment.body, data.costs[0].byMonth["2027-01"]], ["Our first month.", 4000]);
  assert.equal((await run("2027-02-03T05:00:00Z")).did, "nothing");
  const after = (await (await admin.GET(new Request("https://x.test") as never)).json()) as { waiting: null; next: { month: string }; sent: { emailed: number }[] };
  assert.deepEqual([after.waiting, after.next.month, after.sent[0].emailed], [null, "2027-02", 1]);
});
