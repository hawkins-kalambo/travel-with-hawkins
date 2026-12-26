import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../test/support/fakeSupabase.ts";

// The board portal end to end on the server: signing in, what an advisor can
// read and do, and what only the founders can do.

let db: FakeDb;
let signedIn: { id: string } | null = null;
let role = "super_admin";
let isAdmin = false;
let accountExists = false;
let proven = true;
let limited = false;
const emails: { to: string; subject: string; html: string }[] = [];
const authCalls: string[] = [];

mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (t: string) => db.from(t),
      auth: {
        admin: {
          createUser: async () => (accountExists ? { data: { user: null }, error: { code: "email_exists", message: "exists" } } : { data: { user: { id: "user-1" } }, error: null }),
          generateLink: async () => ({ data: { user: { id: "user-1" }, properties: { hashed_token: "h", verification_type: "magiclink" } }, error: null }),
          updateUserById: async () => { authCalls.push("password replaced"); return { error: null }; },
        },
      },
      storage: { from: () => ({ createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://files.test/${path}?token=t` }, error: null }), remove: async () => ({}) }) },
    },
  },
});
mock.module("@/lib/supabaseServer", {
  exports: {
    requireAuthenticatedUser: async () => ({ user: signedIn, error: null }),
    requireAdminUser: async () => (isAdmin ? { authorized: true, user: { id: "admin-1" }, role } : { authorized: false, error: "Admin access required" }),
    createSupabaseServerClient: () => ({ auth: { verifyOtp: async () => { signedIn = { id: "user-1" }; return { data: { session: {} }, error: null }; }, signOut: async (o?: { scope?: string }) => { authCalls.push(`sign out ${o?.scope ?? "here"}`); return {}; } } }),
  },
});
mock.module("@/lib/emailOwnership", { exports: { emailIsProven: async () => proven } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => limited } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.1.1.1" } });
mock.module("@/lib/resend", { exports: { sendEmail: async (m: { to: string; subject: string; html: string }) => { emails.push(m); return { success: true }; } } });

const board = await import("./route.ts");
const signIn = await import("./sign-in/route.ts");
const numbers = await import("./numbers/route.ts");
const paper = await import("./papers/[id]/route.ts");
const admin = await import("../admin/board/route.ts");

const A1 = "00000000-0000-4000-8000-0000000000a1";
const A2 = "00000000-0000-4000-8000-0000000000a2";
const V1 = "00000000-0000-4000-8000-0000000000b1";
const V2 = "00000000-0000-4000-8000-0000000000b2";
const M1 = "00000000-0000-4000-8000-0000000000c1";
const P1 = "00000000-0000-4000-8000-0000000000d1";
const soon = new Date(Date.now() + 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

const req = (body?: unknown) => new Request("https://example.com/x", body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) as never;
const read = async (res: Response) => (await res.json()) as Record<string, never>;
const post = async (body: unknown) => read(await board.POST(req(body)));
const load = async () => read(await board.GET(req()));
const codeFrom = (email: { subject: string }) => email.subject.slice(0, 6);

beforeEach(() => {
  signedIn = null; role = "super_admin"; isAdmin = false; accountExists = false; proven = true; limited = false;
  emails.length = 0; authCalls.length = 0;
  delete process.env.ADMIN_NOTIFICATION_EMAIL;
  db = createFakeDb(
    {
      board_advisors: [
        { id: A1, email: "nkhoma@example.com", full_name: "Mrs T. Nkhoma", status: "active", is_chair: true, user_id: null, code_attempts: 0, promise_accepted_at: null, last_seen_at: null },
        { id: A2, email: "phiri@example.com", full_name: "Mr Phiri", status: "active", is_chair: false, user_id: "user-2", code_attempts: 0, promise_accepted_at: past, last_seen_at: past },
      ],
      board_updates: [], board_advice: [], board_meeting_replies: [], board_paper_reads: [],
      board_votes: [
        { id: V1, question: "Dar es Salaam?", closes_at: soon, decision: null },
        { id: V2, question: "Cash at the office?", closes_at: past, decision: null },
      ],
      board_ballots: [{ vote_id: V1, advisor_id: A2, choice: "against", reason: "Too early" }],
      board_meetings: [{ id: M1, title: "Board meeting", starts_at: soon, ends_at: new Date(Date.parse(soon) + 3600_000).toISOString(), agenda: [], agreed: [], cancelled_at: null }],
      board_papers: [{ id: P1, title: "Budget", file_path: "budget.pdf", meeting_id: M1, vote_id: null }],
      profiles: [{ id: "admin-1", full_name: "Hawkins Kalambo" }],
      operators: [{ id: "00000000-0000-4000-8000-0000000000e1", display_name: "Chigwanya Shutter", status: "paused", is_test: true }],
      bookings: [], audit_logs: [],
    },
    { board_ballots: [["vote_id", "advisor_id"]], board_advisors: [["email"]] }
  );
});
const asPhiri = () => { signedIn = { id: "user-2" }; };

test("a code goes only to an address on the board, and the answer never tells which", async () => {
  const stranger = await signIn.POST(req({ email: "someone@example.com" }));
  const advisor = await signIn.POST(req({ email: " Nkhoma@Example.com " }));
  assert.deepEqual([stranger.status, advisor.status], [200, 200]);
  assert.deepEqual(await stranger.json(), await advisor.json());
  assert.deepEqual(emails.map((e) => e.to), ["nkhoma@example.com"]);
  assert.match(codeFrom(emails[0]), /^\d{6}$/);
  assert.ok(!JSON.stringify(db.tables.board_advisors).includes(codeFrom(emails[0])), "the code itself is not stored");
});

test("the right code signs in once; wrong, old and too many tries do not", async () => {
  await signIn.POST(req({ email: "nkhoma@example.com" }));
  const code = codeFrom(emails[0]);
  const wrong = code === "000000" ? "111111" : "000000";
  assert.equal((await signIn.POST(req({ email: "nkhoma@example.com", code: wrong }))).status, 401);
  assert.equal(signedIn, null);
  assert.equal((await signIn.POST(req({ email: "nkhoma@example.com", code }))).status, 200);
  assert.equal(db.tables.board_advisors[0].user_id, "user-1");
  assert.equal((await signIn.POST(req({ email: "nkhoma@example.com", code }))).status, 401, "a code works once");

  await signIn.POST(req({ email: "nkhoma@example.com" }));
  const second = codeFrom(emails[1]);
  for (let i = 0; i < 5; i++) await signIn.POST(req({ email: "nkhoma@example.com", code: second === "000000" ? "111111" : "000000" }));
  assert.equal((await signIn.POST(req({ email: "nkhoma@example.com", code: second }))).status, 401, "locked after 5 tries");

  await signIn.POST(req({ email: "nkhoma@example.com" }));
  db.tables.board_advisors[0].code_expires_at = past;
  assert.equal((await signIn.POST(req({ email: "nkhoma@example.com", code: codeFrom(emails[2]) }))).status, 401, "too old");
});

test("someone who opened an account with an advisor's email before loses that password", async () => {
  accountExists = true; proven = false;
  await signIn.POST(req({ email: "nkhoma@example.com" }));
  assert.equal((await signIn.POST(req({ email: "nkhoma@example.com", code: codeFrom(emails[0]) }))).status, 200);
  assert.deepEqual(authCalls, ["password replaced", "sign out others"]);
});

test("an account that was already checked keeps its password", async () => {
  accountExists = true;
  await signIn.POST(req({ email: "nkhoma@example.com" }));
  await signIn.POST(req({ email: "nkhoma@example.com", code: codeFrom(emails[0]) }));
  assert.deepEqual(authCalls, []);
});

test("only advisors get in, and a removed advisor is out at once", async () => {
  assert.equal((await board.GET(req())).status, 401);
  signedIn = { id: "a-customer" };
  assert.equal((await board.GET(req())).status, 403);
  assert.equal((await numbers.GET(req())).status, 403);
  assert.equal((await paper.GET(req(), { params: Promise.resolve({ id: P1 }) })).status, 403);
  asPhiri();
  assert.equal((await board.GET(req())).status, 200);
  db.tables.board_advisors[1].status = "removed";
  assert.equal((await board.GET(req())).status, 403);
});

test("nothing opens before the promise is accepted", async () => {
  signedIn = { id: "user-1" };
  db.tables.board_advisors[0].user_id = "user-1";
  const first = await load() as unknown as { board: null; advisor: { needsPromise: boolean } };
  assert.deepEqual([first.board, first.advisor.needsPromise], [null, true]);
  assert.equal((await board.POST(req({ action: "vote", voteId: V1, choice: "for" }))).status, 403);
  assert.equal((await numbers.GET(req())).status, 403);
  await post({ action: "promise" });
  assert.ok((await load()).board);
});

test("the result stays hidden until the advisor votes, and never says who voted what", async () => {
  signedIn = { id: "user-1" };
  Object.assign(db.tables.board_advisors[0], { user_id: "user-1", promise_accepted_at: past });
  type Votes = { board: { votes: { id: string; result: unknown; votedCount: number; myChoice: string | null }[] } };
  const before = (await load() as unknown as Votes).board.votes.find((v) => v.id === V1)!;
  assert.deepEqual([before.result, before.votedCount], [null, 1]);
  assert.doesNotMatch(JSON.stringify(before), /against|Too early/i);

  assert.equal((await board.POST(req({ action: "vote", voteId: V1, choice: "for", reason: "Good road" }))).status, 200);
  const after = await load();
  assert.deepEqual((after as unknown as Votes).board.votes.find((v) => v.id === V1)!.result, { for: 1, against: 1, abstain: 0 });
  assert.doesNotMatch(JSON.stringify(after), /Too early/, "another advisor's reason stays with the founders");
  assert.equal((await board.POST(req({ action: "vote", voteId: V1, choice: "against" }))).status, 409, "one vote each");
  assert.equal((await board.POST(req({ action: "vote", voteId: V2, choice: "for" }))).status, 409, "closed");
});

test("an advisor can send advice and reply to a meeting", async () => {
  process.env.ADMIN_NOTIFICATION_EMAIL = "team@example.com";
  asPhiri();
  assert.equal((await board.POST(req({ action: "advise", area: "service", body: "Answer <b>faster</b> at night" }))).status, 200);
  assert.equal(db.tables.board_advice[0].advisor_id, A2);
  assert.equal(emails[0].to, "team@example.com");
  assert.match(emails[0].html, /&lt;b&gt;faster/);
  assert.equal((await board.POST(req({ action: "advise", area: "secrets", body: "Hello there" }))).status, 400);
  assert.equal((await board.POST(req({ action: "reply", meetingId: M1, coming: true }))).status, 200);
  assert.equal(db.tables.board_meeting_replies[0].coming, true);
});

test("opening a paper marks it as read and goes to a short-lived link", async () => {
  asPhiri();
  const res = await paper.GET(req(), { params: Promise.resolve({ id: P1 }) });
  assert.match(res.headers.get("location") ?? "", /files\.test\/budget\.pdf/);
  assert.equal(db.tables.board_paper_reads[0].advisor_id, A2);
});

test("an advisor can't use the admin side", async () => {
  asPhiri();
  assert.equal((await admin.GET(req())).status, 403);
  assert.equal((await admin.POST(req({ action: "invite", name: "A friend", email: "f@example.com" }))).status, 403);
});

test("admins: only a super admin invites; everyone on the board hears about a new vote", async () => {
  isAdmin = true;
  role = "admin";
  assert.equal((await admin.POST(req({ action: "invite", name: "Dr Mwale", email: "mwale@example.com" }))).status, 403);
  role = "super_admin";
  assert.equal((await admin.POST(req({ action: "invite", name: "Dr Mwale", email: "Mwale@example.com" }))).status, 200);
  assert.equal((await admin.POST(req({ action: "invite", name: "Dr Mwale", email: "mwale@example.com" }))).status, 409);
  assert.equal(emails.at(-1)?.to, "mwale@example.com");
  emails.length = 0;
  assert.equal((await admin.POST(req({ action: "openVote", question: "Open an office in Lilongwe?", closesAt: soon }))).status, 200);
  assert.equal(emails.length, 3);
  assert.equal((await admin.POST(req({ action: "openVote", question: "Too late?", closesAt: past }))).status, 400);
});

test("the founders decide only after a vote has closed", async () => {
  isAdmin = true;
  assert.equal((await admin.POST(req({ action: "decide", id: V1, decision: "yes" }))).status, 409);
  assert.equal((await admin.POST(req({ action: "decide", id: V2, decision: "no", note: "Later" }))).status, 200);
  assert.equal(db.tables.board_votes[1].decision, "no");
});

test("before 1 January 2027 there are no numbers, only the start date", async (t) => {
  asPhiri();
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-31T21:00:00Z") });
  assert.deepEqual(await read(await numbers.GET(req())), { success: true, startsOn: "2027-01-01", numbers: null } as never);
});
