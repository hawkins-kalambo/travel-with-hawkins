import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { fullDay, clock, isDecision, readAgenda, readAgreed, shortDay } from "@/lib/board";
import { emailTheBoard, isEmail, normaliseEmail, PAPERS_BUCKET, sendBoardEmail } from "@/lib/boardServer";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// Admin side of the Board of Advisors portal. Only admins reach it, and only
// a super admin can invite or remove an advisor.

type Body = Record<string, unknown>;
const UUID = /^[0-9a-f-]{36}$/i;
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const id = (value: unknown) => (typeof value === "string" && UUID.test(value) ? value : null);
const instant = (value: unknown) => {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? null : at;
};

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const [advisors, updates, advice, votes, ballots, meetings, replies, papers, reads, companies, tests] = await Promise.all([
    supabaseAdmin.from("board_advisors").select("id, email, full_name, about, is_chair, status, user_id, promise_accepted_at, last_seen_at, created_at").eq("status", "active").order("created_at"),
    supabaseAdmin.from("board_updates").select("id, body, author_name, plan_steps, plan_at, created_at").order("created_at", { ascending: false }).limit(1),
    supabaseAdmin.from("board_advice").select("id, advisor_id, area, body, status, reply, replied_by, replied_at, created_at").order("created_at", { ascending: false }).limit(100),
    supabaseAdmin.from("board_votes").select("id, question, gain, cost, risk, closes_at, decision, decision_note, decided_at, created_at").order("closes_at", { ascending: false }).limit(40),
    supabaseAdmin.from("board_ballots").select("vote_id, advisor_id, choice, reason, created_at").limit(1000),
    supabaseAdmin.from("board_meetings").select("id, title, starts_at, ends_at, place, agenda, agreed, cancelled_at").order("starts_at", { ascending: false }).limit(24),
    supabaseAdmin.from("board_meeting_replies").select("meeting_id, advisor_id, coming").limit(1000),
    supabaseAdmin.from("board_papers").select("id, title, meeting_id, vote_id, created_at").order("created_at", { ascending: false }).limit(100),
    supabaseAdmin.from("board_paper_reads").select("paper_id, advisor_id").limit(2000),
    supabaseAdmin.from("operators").select("id, display_name, status, is_test").order("display_name"),
    supabaseAdmin.from("bookings").select("booking_id, name, travel_date, created_at").eq("is_test", true).order("created_at", { ascending: false }).limit(50),
  ]);
  const failed = [advisors, updates, advice, votes, ballots, meetings, replies, papers, reads, companies, tests].find((result) => result.error);
  if (failed?.error) {
    const missing = ["42P01", "42703", "PGRST204", "PGRST205"].includes(failed.error.code);
    return jsonError(missing ? "The database update for the board portal hasn't been applied yet" : "Unable to load the board", 500);
  }
  return NextResponse.json(
    {
      success: true,
      canInvite: auth.role === "super_admin",
      advisors: (advisors.data ?? []).map((a) => ({ id: a.id, email: a.email, name: a.full_name, about: a.about, isChair: a.is_chair, joined: Boolean(a.user_id && a.promise_accepted_at), lastSeenAt: a.last_seen_at })),
      update: updates.data?.[0] ? { body: updates.data[0].body, author: updates.data[0].author_name, planSteps: updates.data[0].plan_steps, planAt: updates.data[0].plan_at, createdAt: updates.data[0].created_at } : null,
      advice: (advice.data ?? []).map((a) => ({ id: a.id, advisorId: a.advisor_id, area: a.area, body: a.body, status: a.status, reply: a.reply, repliedBy: a.replied_by, createdAt: a.created_at })),
      votes: (votes.data ?? []).map((v) => ({
        id: v.id, question: v.question, gain: v.gain, cost: v.cost, risk: v.risk, closesAt: v.closes_at, decision: v.decision, decisionNote: v.decision_note,
        ballots: (ballots.data ?? []).filter((b) => b.vote_id === v.id).map((b) => ({ advisorId: b.advisor_id, choice: b.choice, reason: b.reason })),
      })),
      meetings: (meetings.data ?? []).map((m) => ({
        id: m.id, title: m.title, startsAt: m.starts_at, endsAt: m.ends_at, place: m.place, agenda: readAgenda(m.agenda), agreed: readAgreed(m.agreed), cancelled: Boolean(m.cancelled_at),
        replies: (replies.data ?? []).filter((r) => r.meeting_id === m.id).map((r) => ({ advisorId: r.advisor_id, coming: r.coming })),
      })),
      papers: (papers.data ?? []).map((p) => ({ id: p.id, title: p.title, meetingId: p.meeting_id, voteId: p.vote_id, createdAt: p.created_at, readBy: (reads.data ?? []).filter((r) => r.paper_id === p.id).map((r) => r.advisor_id) })),
      companies: (companies.data ?? []).map((c) => ({ id: c.id, name: c.display_name, status: c.status, isTest: c.is_test === true })),
      testBookings: (tests.data ?? []).map((b) => ({ bookingId: b.booking_id, name: b.name, travelDate: b.travel_date })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const user = auth.user;
  const body = (await request.json().catch(() => ({}))) as Body;
  const action = typeof body.action === "string" ? body.action : "";

  const { data: me } = await supabaseAdmin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const myName = text(me?.full_name, 80) || "The team";
  const log = (what: string, entityType: string, entityId: string, value: Body = {}) =>
    supabaseAdmin.from("audit_logs").insert({ actor_user_id: user.id, actor_role: auth.role ?? "admin", action: what, entity_type: entityType, entity_id: entityId, new_value: value });
  const done = (extra: Body = {}) => NextResponse.json({ success: true, ...extra });

  switch (action) {
    case "invite": {
      if (auth.role !== "super_admin") return jsonError("Only a super admin can invite an advisor", 403);
      const email = normaliseEmail(body.email);
      const name = text(body.name, 120);
      if (name.length < 2 || !isEmail(email)) return jsonError("Add their full name and email", 400);
      const row = { full_name: name, about: text(body.about, 200) || null, status: "active", invited_by: user.id };
      const { data: before } = await supabaseAdmin.from("board_advisors").select("id, status").eq("email", email).maybeSingle();
      if (before?.status === "active") return jsonError("This person is already on the board", 409);
      const saved = before
        ? await supabaseAdmin.from("board_advisors").update(row).eq("id", before.id).select("id").single()
        : await supabaseAdmin.from("board_advisors").insert({ ...row, email }).select("id").single();
      if (saved.error || !saved.data) return jsonError("The invitation was not saved. Try again.", 500);
      await log("board_advisor_invite", "board_advisor", saved.data.id, { email });
      const sent = await sendInvitation(email, name, myName);
      return done({ emailed: sent });
    }
    case "resend": {
      if (auth.role !== "super_admin") return jsonError("Only a super admin can invite an advisor", 403);
      const { data: advisor } = await supabaseAdmin.from("board_advisors").select("email, full_name").eq("id", id(body.id) ?? "").eq("status", "active").maybeSingle();
      if (!advisor) return jsonError("Advisor not found", 404);
      return (await sendInvitation(advisor.email, advisor.full_name, myName)) ? done() : jsonError("The email was not sent. Try again.", 502);
    }
    case "remove": {
      if (auth.role !== "super_admin") return jsonError("Only a super admin can remove an advisor", 403);
      const advisorId = id(body.id);
      if (!advisorId) return jsonError("Advisor not found", 404);
      const { error } = await supabaseAdmin.from("board_advisors").update({ status: "removed", is_chair: false, code_hash: null }).eq("id", advisorId);
      if (error) return jsonError("That did not save. Try again.", 500);
      await log("board_advisor_remove", "board_advisor", advisorId);
      return done();
    }
    case "chair": {
      const advisorId = id(body.id);
      if (!advisorId || typeof body.isChair !== "boolean") return jsonError("Advisor not found", 404);
      // One chair at a time: the database refuses a second, so clear the old one first.
      const cleared = await supabaseAdmin.from("board_advisors").update({ is_chair: false }).eq("is_chair", true);
      const { error } = body.isChair ? await supabaseAdmin.from("board_advisors").update({ is_chair: true }).eq("id", advisorId).eq("status", "active") : cleared;
      if (error) return jsonError("That did not save. Try again.", 500);
      await log("board_chair", "board_advisor", advisorId, { is_chair: body.isChair });
      return done();
    }
    case "answer": {
      const adviceId = id(body.id);
      const reply = text(body.reply, 2000);
      if (!adviceId || !reply) return jsonError("Write your answer first", 400);
      const { data: advice, error } = await supabaseAdmin
        .from("board_advice")
        .update({ reply, status: body.done === true ? "done" : "replied", replied_by: myName, replied_at: new Date().toISOString() })
        .eq("id", adviceId)
        .select("advisor_id, body")
        .single();
      if (error || !advice) return jsonError("Your answer was not saved. Try again.", 500);
      const { data: advisor } = await supabaseAdmin.from("board_advisors").select("email, full_name").eq("id", advice.advisor_id).eq("status", "active").maybeSingle();
      const emailed = !advisor || (await sendBoardEmail(advisor.email, "An answer to your advice", { name: advisor.full_name, title: `${myName} answered your advice`, lines: [`You wrote: ${String(advice.body).slice(0, 300)}`, reply], button: { label: "Open the board portal", path: "/board/advice" } }));
      return done({ emailed });
    }
    case "openVote": {
      const question = text(body.question, 200);
      const closes = instant(body.closesAt);
      if (question.length < 5) return jsonError("Write the question", 400);
      if (!closes || closes < Date.now() + 3600_000) return jsonError("Choose a closing time that is at least 1 hour away", 400);
      const { data, error } = await supabaseAdmin
        .from("board_votes")
        .insert({ question, gain: text(body.gain, 600) || null, cost: text(body.cost, 600) || null, risk: text(body.risk, 600) || null, closes_at: new Date(closes).toISOString() })
        .select("id, closes_at")
        .single();
      if (error || !data) return jsonError("The vote was not opened. Try again.", 500);
      await log("board_vote_open", "board_vote", data.id, { question });
      const emailed = await emailTheBoard("A vote is waiting for you", { title: question, lines: [`Please vote before ${shortDay(data.closes_at)}, ${clock(data.closes_at)}.`, "You see the result after you vote."], button: { label: "Read and vote", path: "/board/votes" } });
      return done({ emailed });
    }
    case "decide": {
      const voteId = id(body.id);
      if (!voteId || !isDecision(body.decision)) return jsonError("Choose what the founders decided", 400);
      const { data, error } = await supabaseAdmin
        .from("board_votes")
        .update({ decision: body.decision, decision_note: text(body.note, 600) || null, decided_at: new Date().toISOString() })
        .eq("id", voteId)
        .lte("closes_at", new Date().toISOString())
        .select("id");
      if (error) return jsonError("The decision was not saved. Try again.", 500);
      if (!data?.length) return jsonError("Wait until the vote has closed", 409);
      await log("board_vote_decide", "board_vote", voteId, { decision: body.decision });
      return done();
    }
    case "meeting": {
      const starts = instant(body.startsAt);
      const ends = instant(body.endsAt);
      const title = text(body.title, 120);
      if (title.length < 2 || !starts || !ends) return jsonError("Add a title, a start and an end", 400);
      if (ends <= starts) return jsonError("The meeting must end after it starts", 400);
      const row = { title, starts_at: new Date(starts).toISOString(), ends_at: new Date(ends).toISOString(), place: text(body.place, 300) || null, agenda: readAgenda(body.agenda), agreed: readAgreed(body.agreed) };
      const meetingId = id(body.id);
      if (!meetingId && starts < Date.now()) return jsonError("Choose a day that has not passed", 400);
      const saved = meetingId ? await supabaseAdmin.from("board_meetings").update(row).eq("id", meetingId).select("id").single() : await supabaseAdmin.from("board_meetings").insert(row).select("id").single();
      if (saved.error || !saved.data) return jsonError("The meeting was not saved. Try again.", 500);
      await log(meetingId ? "board_meeting_edit" : "board_meeting_add", "board_meeting", saved.data.id, { title });
      if (meetingId) return done();
      const emailed = await emailTheBoard(`Board meeting, ${shortDay(row.starts_at)}`, { title, lines: [`${fullDay(row.starts_at)}, ${clock(row.starts_at)} to ${clock(row.ends_at)}.`, ...(row.place ? [row.place] : []), "Please tell us if you can come."], button: { label: "See the agenda and reply", path: "/board/meetings" } });
      return done({ emailed });
    }
    case "cancelMeeting": {
      const meetingId = id(body.id);
      if (!meetingId) return jsonError("Meeting not found", 404);
      const { data, error } = await supabaseAdmin.from("board_meetings").update({ cancelled_at: new Date().toISOString() }).eq("id", meetingId).is("cancelled_at", null).select("title, starts_at");
      if (error) return jsonError("That did not save. Try again.", 500);
      if (!data?.length) return jsonError("This meeting is already cancelled", 409);
      await log("board_meeting_cancel", "board_meeting", meetingId);
      const emailed = await emailTheBoard("The board meeting is cancelled", { title: `Cancelled: ${data[0].title}`, lines: [`The meeting on ${fullDay(data[0].starts_at)} will not take place.`] });
      return done({ emailed });
    }
    case "update": {
      const note = text(body.body, 2000);
      const steps = (Array.isArray(body.planSteps) ? body.planSteps : []).map((step) => text(step, 24)).filter(Boolean).slice(0, 5);
      const at = Math.min(Math.max(1, Math.trunc(Number(body.planAt)) || 1), Math.max(1, steps.length));
      if (!note) return jsonError("Write your note first", 400);
      const { data, error } = await supabaseAdmin.from("board_updates").insert({ body: note, author_name: myName, plan_steps: steps, plan_at: at }).select("id").single();
      if (error || !data) return jsonError("Your note was not saved. Try again.", 500);
      await log("board_update", "board_update", data.id);
      return done();
    }
    case "removePaper": {
      const paperId = id(body.id);
      if (!paperId) return jsonError("Paper not found", 404);
      const { data } = await supabaseAdmin.from("board_papers").select("file_path, title").eq("id", paperId).maybeSingle();
      if (!data) return jsonError("Paper not found", 404);
      const { error } = await supabaseAdmin.from("board_papers").delete().eq("id", paperId);
      if (error) return jsonError("That did not save. Try again.", 500);
      await supabaseAdmin.storage.from(PAPERS_BUCKET).remove([data.file_path]);
      await log("board_paper_remove", "board_paper", paperId, { title: data.title });
      return done();
    }
    case "testCompany": {
      const operatorId = id(body.id);
      if (!operatorId || typeof body.isTest !== "boolean") return jsonError("Company not found", 404);
      const { error } = await supabaseAdmin.from("operators").update({ is_test: body.isTest }).eq("id", operatorId);
      if (error) return jsonError("That did not save. Try again.", 500);
      await log("operator_test_mark", "operator", operatorId, { is_test: body.isTest });
      return done();
    }
    case "testBooking": {
      const bookingId = text(body.bookingId, 40).toUpperCase();
      if (!bookingId || typeof body.isTest !== "boolean") return jsonError("Add the booking number", 400);
      const { data, error } = await supabaseAdmin.from("bookings").update({ is_test: body.isTest }).eq("booking_id", bookingId).select("booking_id");
      if (error) return jsonError("That did not save. Try again.", 500);
      if (!data?.length) return jsonError("No booking has that number", 404);
      await log("booking_test_mark", "booking", bookingId, { is_test: body.isTest });
      return done();
    }
    default:
      return jsonError("Unknown action", 400);
  }
}

const sendInvitation = (email: string, name: string, from: string) =>
  sendBoardEmail(email, "You are invited to the Board of Advisors", {
    name,
    title: "Welcome to our Board of Advisors",
    lines: [
      `${from} invites you to advise Travel with Hawkins, the Malawian platform for booking buses, taxis, car hire and tours.`,
      "In the board portal you can see how the business is doing, send advice, vote on big questions and read the papers for our meetings.",
      "You do not need a password. Enter this email address and we send you a code.",
    ],
    button: { label: "Open the board portal", path: "/board/login" },
  });
