import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { countUnread, type ConversationRow } from "@/lib/operatorMessages";

// Admin: every operator conversation, newest first, with unread counts.
//   GET          the list, plus operators (to start a conversation) and admins (to assign)
//   GET ?peek=1  just the total unread, for the menu badge
// Either way, marks the admin side as looking, so no SMS goes out meanwhile.

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const now = new Date().toISOString();
  await supabaseAdmin.from("operator_conversations").update({ admin_last_seen_at: now }).not("operator_id", "is", null);

  const { data } = await supabaseAdmin
    .from("operator_conversations")
    .select("*")
    .not("last_message_at", "is", null)
    .order("last_message_at", { ascending: false })
    .limit(200);
  const conversations = (data ?? []) as ConversationRow[];

  const unreadByOperator = new Map<string, number>();
  await Promise.all(
    conversations
      .filter((c) => c.last_message_at && (!c.admin_last_read_at || c.last_message_at > c.admin_last_read_at))
      .map(async (c) => unreadByOperator.set(c.operator_id, await countUnread(c.operator_id, "admin", c.admin_last_read_at)))
  );
  const unreadTotal = [...unreadByOperator.values()].reduce((a, b) => a + b, 0);

  if (request.nextUrl.searchParams.get("peek") === "1") {
    return NextResponse.json({ success: true, unreadTotal }, { headers: { "Cache-Control": "no-store" } });
  }

  const [{ data: operators }, { data: admins }] = await Promise.all([
    supabaseAdmin.from("operators").select("id, display_name, status, application_status").order("display_name"),
    supabaseAdmin.from("profiles").select("id, full_name, email, role").in("role", ["admin", "super_admin"]),
  ]);
  const names = new Map((operators ?? []).map((o) => [String(o.id), String(o.display_name)]));
  const adminNames = new Map((admins ?? []).map((a) => [String(a.id), String(a.full_name || a.email || "Admin")]));

  return NextResponse.json(
    {
      success: true,
      unreadTotal,
      conversations: conversations.map((c) => ({
        operatorId: c.operator_id,
        operatorName: names.get(c.operator_id) ?? "Unknown operator",
        lastMessageAt: c.last_message_at,
        preview: c.last_message_preview,
        lastSenderKind: c.last_sender_kind,
        unread: unreadByOperator.get(c.operator_id) ?? 0,
        assignedAdminId: c.assigned_admin_id,
        assignedAdminName: c.assigned_admin_id ? adminNames.get(c.assigned_admin_id) ?? "Admin" : null,
        resolved: Boolean(c.resolved_at),
      })),
      operators: (operators ?? [])
        .filter((o) => o.application_status !== "rejected")
        .map((o) => ({ id: String(o.id), name: String(o.display_name) })),
      admins: [...adminNames.entries()].map(([id, name]) => ({ id, name })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
