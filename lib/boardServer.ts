import "server-only";

import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { BOARD_COUNTS_FROM, canSeeResult, addMonths, readAgenda, readAgreed, tally, type BoardData, type Decision } from "@/lib/board";
import type { BoardRecords } from "@/lib/boardNumbers";
import { emailIsProven } from "@/lib/emailOwnership";
import { escapeHtml } from "@/lib/escapeHtml";
import { logError } from "@/lib/logger";
import { sendEmail } from "@/lib/resend";
import { SITE_URL } from "@/lib/siteUrl";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { createSupabaseServerClient, requireAuthenticatedUser } from "@/lib/supabaseServer";

// Everything the Board of Advisors portal does on the server. Access comes
// from board_advisors alone: an advisor's account opens nothing else.

export const PAPERS_BUCKET = "board-papers";
export const MAX_PAPER_BYTES = 4 * 1024 * 1024;
const CODE_MINUTES = 10;
const CODE_ATTEMPTS = 5;

type Row = Record<string, unknown>;
const str = (value: unknown) => (value == null ? "" : String(value));
const orNull = (value: unknown) => (value == null || value === "" ? null : String(value));

export const normaliseEmail = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
export const isEmail = (value: string) => value.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export type Advisor = { id: string; full_name: string; email: string; is_chair: boolean; promise_accepted_at: string | null; last_seen_at: string | null };

/** The signed-in advisor, or the reason they can't come in. */
export async function requireAdvisor(request: NextRequest, options: { promised?: boolean } = {}): Promise<{ ok: true; advisor: Advisor } | { ok: false; status: number; error: string }> {
  const { user, error } = await requireAuthenticatedUser(request, NextResponse.next());
  if (error || !user) return { ok: false, status: 401, error: "Please sign in" };
  const { data, error: loadError } = await supabaseAdmin
    .from("board_advisors")
    .select("id, full_name, email, is_chair, promise_accepted_at, last_seen_at")
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (loadError) return { ok: false, status: 500, error: "We could not open the board portal. Try again shortly." };
  if (!data) return { ok: false, status: 403, error: "This account is not on the board" };
  const advisor = data as Advisor;
  if (options.promised !== false && !advisor.promise_accepted_at) return { ok: false, status: 403, error: "Please read and accept the promise first" };
  return { ok: true, advisor };
}

// ---------------------------------------------------------------- signing in

const hash = (code: string) => createHash("sha256").update(code).digest("hex");

/** Emails a sign-in code, only when the address is on the board. The caller answers the same either way. */
export async function sendBoardCode(email: string): Promise<void> {
  const { data } = await supabaseAdmin.from("board_advisors").select("id, full_name").eq("email", email).eq("status", "active").maybeSingle();
  if (!data) return;
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const { error } = await supabaseAdmin
    .from("board_advisors")
    .update({ code_hash: hash(code), code_expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(), code_attempts: 0 })
    .eq("id", data.id);
  if (error) return logError("Board sign-in code could not be saved", { error: error.message });
  await sendBoardEmail(email, `${code} is your sign-in code`, {
    name: str(data.full_name),
    title: "Your sign-in code",
    lines: [`It works for ${CODE_MINUTES} minutes and can be used once.`, "If you did not ask for it, you can ignore this email."],
    code,
  });
}

/**
 * Checks the code and signs the advisor in. The code proves the address is
 * theirs, so only now is the account tied to their place on the board.
 */
export async function signInWithBoardCode(request: NextRequest, response: NextResponse, email: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const wrong = { ok: false as const, error: "That code is wrong or too old. Ask for a new one." };
  const { data } = await supabaseAdmin
    .from("board_advisors")
    .select("id, user_id, full_name, code_hash, code_expires_at, code_attempts")
    .eq("email", email)
    .eq("status", "active")
    .maybeSingle();
  if (!data?.code_hash || !data.code_expires_at || Date.parse(data.code_expires_at) < Date.now() || data.code_attempts >= CODE_ATTEMPTS) return wrong;

  // Count the try before comparing. Matching on the old count means two tries at once can't both slip through.
  const { data: counted } = await supabaseAdmin
    .from("board_advisors")
    .update({ code_attempts: data.code_attempts + 1 })
    .eq("id", data.id)
    .eq("code_attempts", data.code_attempts)
    .eq("code_hash", data.code_hash)
    .select("id");
  if (!Array.isArray(counted) || !counted.length) return wrong;
  if (!timingSafeEqual(Buffer.from(hash(code)), Buffer.from(String(data.code_hash)))) return wrong;

  const failed = { ok: false as const, error: "We could not sign you in. Ask for a new code and try again." };
  const created = await supabaseAdmin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: data.full_name } });
  if (created.error && !["email_exists", "user_already_exists"].includes(str(created.error.code))) {
    logError("Board account could not be made", { error: created.error.message });
    return failed;
  }
  const link = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email });
  const user = link.data?.user;
  const properties = link.data?.properties;
  if (link.error || !user || !properties) {
    logError("Board sign-in link failed", { error: link.error?.message });
    return failed;
  }
  // Someone may have opened an account with this address before without owning
  // it. Their password must not open the board, so it is replaced.
  const unproven = Boolean(created.error) && data.user_id !== user.id && !(await emailIsProven(user));
  if (unproven) {
    const reset = await supabaseAdmin.auth.admin.updateUserById(user.id, { password: randomBytes(32).toString("base64url") });
    if (reset.error) {
      logError("Board account could not be secured", { error: reset.error.message });
      return failed;
    }
  }
  const supabase = createSupabaseServerClient(request, response);
  const verified = await supabase.auth.verifyOtp({ token_hash: properties.hashed_token, type: properties.verification_type });
  if (verified.error || !verified.data.session) {
    logError("Board sign-in failed", { error: verified.error?.message });
    return failed;
  }
  if (unproven) await supabase.auth.signOut({ scope: "others" });

  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from("board_advisors").update({ user_id: user.id, code_hash: null, code_expires_at: null, code_attempts: 0, last_seen_at: now }).eq("id", data.id);
  if (error) {
    logError("Board account could not be linked", { error: error.message });
    await supabase.auth.signOut();
    return failed;
  }
  return { ok: true };
}

// -------------------------------------------------------------------- emails

type EmailContent = { name?: string; title: string; lines: string[]; code?: string; button?: { label: string; path: string } };
export function boardEmailHtml({ name, title, lines, code, button }: EmailContent): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;background:#f4f8fd;font-family:Arial,sans-serif;color:#0b1931;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 14px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:18px;overflow:hidden;">
<tr><td style="background:#0d2655;border-bottom:4px solid #f56600;padding:18px 26px;color:#ffffff;font-size:16px;font-weight:bold;">Travel with Hawkins, Board of Advisors</td></tr>
<tr><td style="padding:26px;font-size:16px;line-height:1.55;">
<h1 style="margin:0 0 14px;font-size:21px;line-height:1.25;color:#0d2655;">${escapeHtml(title)}</h1>
${name ? `<p style="margin:0 0 12px;">Dear ${escapeHtml(name)},</p>` : ""}
${code ? `<p style="margin:0 0 16px;padding:16px;background:#eef3fa;border-radius:12px;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px;color:#0d2655;">${escapeHtml(code)}</p>` : ""}
${lines.map((line) => `<p style="margin:0 0 12px;white-space:pre-line;">${escapeHtml(line)}</p>`).join("\n")}
${button ? `<p style="margin:20px 0 4px;"><a href="${SITE_URL}${button.path}" style="display:inline-block;background:#f56600;color:#0b1931;font-weight:bold;text-decoration:none;padding:14px 22px;border-radius:12px;">${escapeHtml(button.label)}</a></p>` : ""}
</td></tr></table></td></tr></table></body></html>`;
}
export async function sendBoardEmail(to: string, subject: string, content: EmailContent): Promise<boolean> {
  const result = await sendEmail({ to, subject, html: boardEmailHtml(content) });
  return result.success;
}
/** To every advisor who has joined or been invited. Returns how many were sent. */
export async function emailTheBoard(subject: string, content: Omit<EmailContent, "name">): Promise<number> {
  const { data } = await supabaseAdmin.from("board_advisors").select("email, full_name").eq("status", "active").limit(50);
  let sent = 0;
  // One after the other: the email service refuses a burst.
  for (const a of data ?? []) if (await sendBoardEmail(str(a.email), subject, { ...content, name: str(a.full_name) })) sent += 1;
  return sent;
}

// ------------------------------------------------------- what an advisor sees

export async function loadBoard(advisor: Advisor, now: number): Promise<BoardData> {
  const [advisors, updates, advice, votes, ballots, meetings, replies, papers, reads, reports, reportReads] = await Promise.all([
    supabaseAdmin.from("board_advisors").select("id, full_name, status").limit(100),
    supabaseAdmin.from("board_updates").select("body, author_name, plan_steps, plan_at, created_at").order("created_at", { ascending: false }).limit(1),
    supabaseAdmin.from("board_advice").select("id, advisor_id, area, body, status, reply, replied_by, replied_at, created_at").order("created_at", { ascending: false }).limit(60),
    supabaseAdmin.from("board_votes").select("id, question, gain, cost, risk, closes_at, decision, decision_note, decided_at, created_at").order("closes_at", { ascending: false }).limit(40),
    supabaseAdmin.from("board_ballots").select("vote_id, advisor_id, choice, reason").limit(1000),
    supabaseAdmin.from("board_meetings").select("id, title, starts_at, ends_at, place, agenda, agreed, cancelled_at").order("starts_at", { ascending: false }).limit(24),
    supabaseAdmin.from("board_meeting_replies").select("meeting_id, advisor_id, coming").limit(1000),
    supabaseAdmin.from("board_papers").select("id, title, meeting_id, vote_id, created_at").order("created_at", { ascending: false }).limit(100),
    supabaseAdmin.from("board_paper_reads").select("paper_id").eq("advisor_id", advisor.id).limit(1000),
    supabaseAdmin.from("board_reports").select("month, sent_at").eq("status", "sent").order("month", { ascending: false }).limit(1),
    supabaseAdmin.from("board_report_reads").select("month").eq("advisor_id", advisor.id).limit(1000),
  ]);
  const failed = [advisors, updates, advice, votes, ballots, meetings, replies, papers, reads, reports, reportReads].find((result) => result.error);
  if (failed?.error) throw new Error(failed.error.message);

  const people = (advisors.data ?? []) as Row[];
  const names = new Map(people.map((a) => [str(a.id), str(a.full_name)]));
  const members = new Set(people.filter((a) => a.status === "active").map((a) => str(a.id)));
  const read = new Set((reads.data ?? []).map((r) => str(r.paper_id)));
  const update = updates.data?.[0];
  return {
    advisor: { id: advisor.id, name: advisor.full_name, isChair: advisor.is_chair, needsPromise: false },
    advisorCount: members.size,
    update: update ? { body: str(update.body), author: str(update.author_name), createdAt: str(update.created_at), planSteps: (update.plan_steps as string[]) ?? [], planAt: Number(update.plan_at) || 1 } : null,
    advice: (advice.data ?? []).map((a) => ({
      id: str(a.id), from: names.get(str(a.advisor_id)) ?? "An advisor", mine: a.advisor_id === advisor.id, area: a.area, body: str(a.body), status: a.status,
      reply: orNull(a.reply), repliedBy: orNull(a.replied_by), createdAt: str(a.created_at),
    })),
    votes: (votes.data ?? []).map((v) => {
      const cast = (ballots.data ?? []).filter((b) => b.vote_id === v.id);
      const mine = cast.find((b) => b.advisor_id === advisor.id);
      const closesAt = str(v.closes_at);
      return {
        id: str(v.id), question: str(v.question), gain: orNull(v.gain), cost: orNull(v.cost), risk: orNull(v.risk), closesAt, open: Date.parse(closesAt) > now,
        myChoice: mine?.choice ?? null, myReason: orNull(mine?.reason), votedCount: cast.length, advisorCount: members.size,
        // Never sent before they have voted, so it can't sway them.
        result: canSeeResult({ closesAt }, Boolean(mine), now) ? tally(cast as { choice: string }[]) : null,
        decision: (v.decision as Decision | null) ?? null, decisionNote: orNull(v.decision_note), decidedAt: orNull(v.decided_at),
      };
    }),
    meetings: (meetings.data ?? []).map((m) => {
      const answers = (replies.data ?? []).filter((r) => r.meeting_id === m.id && members.has(str(r.advisor_id)));
      return {
        id: str(m.id), title: str(m.title), startsAt: str(m.starts_at), endsAt: str(m.ends_at), place: orNull(m.place), agenda: readAgenda(m.agenda), agreed: readAgreed(m.agreed), cancelled: Boolean(m.cancelled_at),
        myReply: answers.find((r) => r.advisor_id === advisor.id)?.coming ?? null, comingCount: answers.filter((r) => r.coming).length,
      };
    }),
    papers: (papers.data ?? []).map((p) => ({ id: str(p.id), title: str(p.title), meetingId: orNull(p.meeting_id), voteId: orNull(p.vote_id), createdAt: str(p.created_at), read: read.has(str(p.id)) })),
    newReport: reports.data?.[0] && !(reportReads.data ?? []).some((r) => r.month === reports.data[0].month) ? { month: str(reports.data[0].month), sentAt: str(reports.data[0].sent_at) } : null,
  };
}

// The database returns at most 1,000 rows a request.
const PAGE = 1000;
async function every(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const list = (data ?? []) as Row[];
    rows.push(...list);
    if (list.length < PAGE) return rows;
  }
}

/** The records behind the board's numbers. Only the columns the totals need. */
export async function loadBoardRecords(month: string, span: number): Promise<BoardRecords> {
  // Bookings are stored in UTC: start a day early and let boardNumbers() cut at midnight in Malawi.
  const start = new Date(Date.parse(`${BOARD_COUNTS_FROM}T00:00:00Z`) - 86_400_000).toISOString();
  const messagesFrom = `${addMonths(month, 1 - span * 2)}-01T00:00:00Z`;
  const db = supabaseAdmin;
  const [bookings, refunds, referrals, operators, vehicles, documents, incidents, reviews, messages, tickets, requests, ambassadors] = await Promise.all([
    every((a, b) => db.from("bookings").select("booking_id, phone, seats, status, destination, journey_origin, journey_destination, booking_fee_amount, booking_fee_status, booking_fee_paid_at, payment_mode, ambassador_id, operator_id, boarded_at, is_test, created_at, service_type, departure_id, fare, fare_status, fare_paid_at, fare_cash_collected_at, platform_commission_amount, platform_commission_percent, travel_date").gte("created_at", start).order("id").range(a, b)),
    every((a, b) => db.from("payments").select("booking_id, paid_amount, refunded_at").gte("refunded_at", start).order("id").range(a, b)),
    every((a, b) => db.from("referrals").select("booking_id, commission_amount, commission_status, created_at").gte("created_at", start).order("id").range(a, b)),
    every((a, b) => db.from("operators").select("id, status, is_test, commission_percent").order("id").range(a, b)),
    every((a, b) => db.from("vehicles").select("id, operator_id, status").order("id").range(a, b)),
    every((a, b) => db.from("operator_documents").select("operator_id, subject_type, subject_id, status, expires_at").order("id").range(a, b)),
    every((a, b) => db.from("incidents").select("operator_id, status, created_at").gte("created_at", start).order("id").range(a, b)),
    every((a, b) => db.from("trip_reviews").select("operator_id, rating, status, created_at").gte("created_at", start).order("id").range(a, b)),
    every((a, b) => db.from("communication_messages").select("conversation_id, direction, sender_id, created_at").in("channel", ["whatsapp", "website"]).eq("visibility", "customer").gte("created_at", messagesFrom > start ? messagesFrom : start).order("id").range(a, b)),
    every((a, b) => db.from("communication_support_tickets").select("status, created_at, updated_at").gte("created_at", start).order("id").range(a, b)),
    every((a, b) => db.from("service_requests").select("status, created_at").gte("created_at", start).order("id").range(a, b)),
    every((a, b) => db.from("ambassadors").select("status").order("id").range(a, b)),
  ]);
  return { bookings, refunds, referrals, operators, vehicles, documents, incidents, reviews, messages, tickets, requests, ambassadors };
}
