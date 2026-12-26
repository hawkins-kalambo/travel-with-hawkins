import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { BOARD_AREAS, isBoardArea, isChoice } from "@/lib/board";
import { jsonError } from "@/lib/apiResponse";
import { loadBoard, requireAdvisor, sendBoardEmail } from "@/lib/boardServer";
import { logError } from "@/lib/logger";
import { isRateLimited } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// The board portal, for a signed-in advisor.
//   GET                                       -> updates, advice, votes, meetings and papers
//   POST { action: "promise" }                -> accepts the promise at the first sign-in
//   POST { action: "advise", area, body }     -> advice to the team
//   POST { action: "vote", voteId, choice, reason }
//   POST { action: "reply", meetingId, coming }

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest) {
  const access = await requireAdvisor(request, { promised: false });
  if (!access.ok) return jsonError(access.error, access.status);
  const { advisor } = access;
  const now = Date.now();
  if (!advisor.promise_accepted_at) {
    return NextResponse.json({ success: true, board: null, advisor: { id: advisor.id, name: advisor.full_name, isChair: advisor.is_chair, needsPromise: true } }, { headers: { "Cache-Control": "no-store" } });
  }
  if (!advisor.last_seen_at || now - Date.parse(advisor.last_seen_at) > 10 * 60_000) {
    await supabaseAdmin.from("board_advisors").update({ last_seen_at: new Date(now).toISOString() }).eq("id", advisor.id);
  }
  try {
    const board = await loadBoard(advisor, now);
    return NextResponse.json({ success: true, advisor: board.advisor, board }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("Board portal could not load", { error: error instanceof Error ? error.message : String(error) });
    return jsonError("We could not load the board portal. Try again shortly.", 500);
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdvisor(request, { promised: false });
  if (!access.ok) return jsonError(access.error, access.status);
  const { advisor } = access;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const now = new Date().toISOString();

  if (body.action === "promise") {
    const { error } = await supabaseAdmin.from("board_advisors").update({ promise_accepted_at: now }).eq("id", advisor.id).is("promise_accepted_at", null);
    return error ? jsonError("That did not save. Try again.", 500) : NextResponse.json({ success: true });
  }
  if (!advisor.promise_accepted_at) return jsonError("Please read and accept the promise first", 403);
  if (await isRateLimited(`board-write:${advisor.id}`, 600, 40)) return jsonError("That is a lot at once. Try again in 10 minutes.", 429);

  if (body.action === "advise") {
    const text = typeof body.body === "string" ? body.body.trim() : "";
    if (!isBoardArea(body.area)) return jsonError("Choose an area", 400);
    if (text.length < 5 || text.length > 2000) return jsonError(text.length > 2000 ? "Please keep it under 2,000 letters" : "Write your advice first", 400);
    const { error } = await supabaseAdmin.from("board_advice").insert({ advisor_id: advisor.id, area: body.area, body: text });
    if (error) return jsonError("Your advice was not sent. Try again.", 500);
    const team = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
    if (team) await sendBoardEmail(team, `Advice from ${advisor.full_name}: ${BOARD_AREAS[body.area]}`, { title: `${advisor.full_name} sent advice`, lines: [text], button: { label: "Answer it", path: "/admin/board" } });
    return NextResponse.json({ success: true });
  }

  if (body.action === "vote") {
    const voteId = typeof body.voteId === "string" ? body.voteId : "";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
    if (!UUID.test(voteId) || !isChoice(body.choice)) return jsonError("Choose For, Against or I cannot vote", 400);
    const { data: vote } = await supabaseAdmin.from("board_votes").select("id, closes_at").eq("id", voteId).maybeSingle();
    if (!vote) return jsonError("This vote no longer exists", 404);
    if (Date.parse(vote.closes_at) <= Date.now()) return jsonError("This vote has closed", 409);
    const { error } = await supabaseAdmin.from("board_ballots").insert({ vote_id: voteId, advisor_id: advisor.id, choice: body.choice, reason: reason || null });
    if (error?.code === "23505") return jsonError("You have already voted", 409);
    return error ? jsonError("Your vote was not sent. Try again.", 500) : NextResponse.json({ success: true });
  }

  if (body.action === "reply") {
    const meetingId = typeof body.meetingId === "string" ? body.meetingId : "";
    if (!UUID.test(meetingId) || typeof body.coming !== "boolean") return jsonError("Tell us if you can come", 400);
    const { data: meeting } = await supabaseAdmin.from("board_meetings").select("id, starts_at, cancelled_at").eq("id", meetingId).maybeSingle();
    if (!meeting || meeting.cancelled_at) return jsonError("This meeting is not taking place", 404);
    if (Date.parse(meeting.starts_at) <= Date.now()) return jsonError("This meeting has already started", 409);
    const { error } = await supabaseAdmin.from("board_meeting_replies").upsert({ meeting_id: meetingId, advisor_id: advisor.id, coming: body.coming, updated_at: now }, { onConflict: "meeting_id,advisor_id" });
    return error ? jsonError("That did not save. Try again.", 500) : NextResponse.json({ success: true });
  }
  return jsonError("Unknown action", 400);
}
