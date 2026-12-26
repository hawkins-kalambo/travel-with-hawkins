import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isRateLimited } from "@/lib/rateLimit";
import { maskPhoneNumber } from "@/lib/phoneNumbers";
import { isMessageKind, MESSAGE_INFO, switchKey } from "@/lib/automaticMessages";
import { exampleMessage, loadSwitches, maskedTestRecipients, sendTestMessage, testedKinds, type MessageRow } from "@/lib/automaticMessagesServer";

export const runtime = "nodejs";

// Admin: trip reminders and bus company alerts.
//   GET ?status=sent|failed|waiting|skipped  -> the switches and the last 100 messages
//   PATCH { kind, enabled }                  -> turn a type on or off (on only after a test)
//   POST { action: "test", kind }            -> a test to the team's own phone or email
//   POST { action: "retry", id }             -> try a failed message again

const FILTERS: Record<string, string[]> = { sent: ["sent"], failed: ["failed"], waiting: ["queued", "sending"], skipped: ["skipped"] };

const missingTable = (error: { code?: string; message?: string }) => error.code === "42P01" || error.code === "PGRST205";

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const status = new URL(request.url).searchParams.get("status") ?? "";
  if (status && !FILTERS[status]) return jsonError("Unknown status", 400);
  let query = supabaseAdmin
    .from("automatic_messages")
    .select("id, kind, channel, booking_id, operator_id, travel_date, recipient, body, status, reason, attempts, next_attempt_at, expires_at, is_test, created_at, sent_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status) query = query.in("status", FILTERS[status]);

  const [{ data, error }, { data: operators }, switches] = await Promise.all([
    query,
    supabaseAdmin.from("operators").select("id, display_name, contact_email, contact_phone, status"),
    loadSwitches(),
  ]);
  if (error) return jsonError(missingTable(error) ? "The database update for automatic messages hasn't been applied yet" : "Unable to load the messages", 500);

  let tested;
  try {
    tested = await testedKinds();
  } catch {
    return jsonError("Unable to load the messages", 500);
  }
  const now = Date.now();
  const nameById = new Map((operators ?? []).map((o) => [String(o.id), String(o.display_name)]));
  return NextResponse.json(
    {
      success: true,
      testTo: maskedTestRecipients(),
      types: switches.map(({ kind, enabled }) => {
        const example = exampleMessage(kind, now);
        return { kind, enabled, tested: tested.has(kind), ...MESSAGE_INFO[kind], example: example.sms ?? null, exampleSubject: example.email?.subject ?? null, exampleHtml: example.email?.html ?? null };
      }),
      messages: ((data ?? []) as MessageRow[]).map((m) => ({
        id: m.id,
        kind: m.kind,
        title: isMessageKind(m.kind) ? MESSAGE_INFO[m.kind].title : m.kind,
        channel: m.channel,
        bookingId: m.booking_id,
        operatorName: m.operator_id ? nameById.get(String(m.operator_id)) ?? null : null,
        recipient: m.recipient ? (m.channel === "email" ? m.recipient.replace(/^(.).*(@.*)$/, "$1***$2") : maskPhoneNumber(m.recipient)) : null,
        body: m.body,
        status: m.status,
        reason: m.reason,
        attempts: m.attempts,
        isTest: m.is_test,
        createdAt: m.created_at,
        sentAt: m.sent_at,
        canRetry: m.status === "failed" && !m.is_test && Date.parse(m.expires_at) > now,
      })),
      missingContacts: (operators ?? [])
        .filter((o) => o.status === "active" && (!o.contact_email || !o.contact_phone))
        .map((o) => ({ id: o.id, name: o.display_name, missing: [!o.contact_phone && "phone", !o.contact_email && "email"].filter(Boolean) })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (!isMessageKind(body.kind) || typeof body.enabled !== "boolean") return jsonError("kind and enabled are required", 400);
  if (body.enabled) {
    try {
      if (!(await testedKinds()).has(body.kind)) return jsonError("Send yourself a test first, then switch it on", 409);
    } catch {
      return jsonError("Unable to check the tests", 500);
    }
  }
  // updated_at is when it was switched on: bookings paid before it never trigger an alert.
  const { data, error } = await supabaseAdmin
    .from("feature_flags")
    .update({ enabled: body.enabled, updated_by: auth.user.id, updated_at: new Date().toISOString() })
    .eq("key", switchKey(body.kind))
    .neq("enabled", body.enabled)
    .select("id, key, enabled");
  if (error) return jsonError("Unable to change the switch", 500);
  if (Array.isArray(data) && data.length) {
    await supabaseAdmin.from("audit_logs").insert({
      actor_user_id: auth.user.id,
      actor_role: auth.role ?? "admin",
      action: body.enabled ? "automatic_message_on" : "automatic_message_off",
      entity_type: "feature_flag",
      entity_id: data[0].id,
      new_value: { kind: body.kind, enabled: body.enabled },
    });
  }
  return NextResponse.json({ success: true });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "test") {
    if (!isMessageKind(body.kind)) return jsonError("Unknown message type", 400);
    if (await isRateLimited(`automatic-message-test:${auth.user.id}`, 600, 10)) return jsonError("That's a lot of tests. Try again in 10 minutes", 429);
    const result = await sendTestMessage(body.kind);
    return result.ok ? NextResponse.json({ success: true }) : jsonError(result.error, 502);
  }
  if (body.action === "retry") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!/^[0-9a-zA-Z-]{1,40}$/.test(id)) return jsonError("id is required", 400);
    const now = new Date().toISOString();
    const { data, error } = await supabaseAdmin
      .from("automatic_messages")
      .update({ status: "queued", attempts: 0, reason: null, next_attempt_at: now, updated_at: now })
      .eq("id", id)
      .eq("status", "failed")
      .eq("is_test", false)
      .gt("expires_at", now)
      .select("id");
    if (error) return jsonError("Unable to retry", 500);
    if (!Array.isArray(data) || !data.length) return jsonError("It's too late to send this message again", 409);
    await supabaseAdmin.from("audit_logs").insert({
      actor_user_id: auth.user.id,
      actor_role: auth.role ?? "admin",
      action: "automatic_message_retry",
      entity_type: "automatic_message",
      entity_id: id,
      new_value: {},
    });
    return NextResponse.json({ success: true });
  }
  return jsonError("Unknown action", 400);
}
