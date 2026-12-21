import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError } from "@/lib/logger";
import { loadConversation, loadThread, postMessage, readIncoming, storeAttachment, ATTACHMENT_BUCKET } from "@/lib/operatorMessages";

type Context = { params: Promise<{ operatorId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadOperator(operatorId: string) {
  if (!UUID.test(operatorId)) return null;
  const { data } = await supabaseAdmin.from("operators").select("id, display_name, contact_name, contact_phone, status").eq("id", operatorId).maybeSingle();
  return data;
}

// GET: one operator's conversation (marks it read for the admin team).
export async function GET(request: NextRequest, context: Context) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const { operatorId } = await context.params;
  const operator = await loadOperator(operatorId);
  if (!operator) return jsonError("Operator not found", 404);

  const [messages, conversation] = await Promise.all([loadThread(operatorId), loadConversation(operatorId)]);
  if (conversation) {
    const now = new Date().toISOString();
    await supabaseAdmin.from("operator_conversations").update({ admin_last_read_at: now, admin_last_seen_at: now }).eq("operator_id", operatorId);
  }
  return NextResponse.json(
    {
      success: true,
      operator: { id: operator.id, name: operator.display_name, contactName: operator.contact_name, contactPhone: operator.contact_phone, status: operator.status },
      assignedAdminId: conversation?.assigned_admin_id ?? null,
      resolved: Boolean(conversation?.resolved_at),
      operatorLastReadAt: conversation?.operator_last_read_at ?? null,
      messages,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// POST: the admin team writes to the operator.
export async function POST(request: NextRequest, context: Context) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const { operatorId } = await context.params;
  if (!(await loadOperator(operatorId))) return jsonError("Operator not found", 404);
  const incoming = await readIncoming(request);
  if (!incoming.ok) return jsonError(incoming.error, 400);

  let attachment = null;
  if (incoming.file) {
    try {
      attachment = await storeAttachment(operatorId, incoming.file);
    } catch (error) {
      logError("Admin message attachment upload failed", { operatorId, error: error instanceof Error ? error.message : String(error) });
      return jsonError("Couldn't upload the file. Try again.", 500);
    }
  }
  const { data: profile } = await supabaseAdmin.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle();
  const firstName = String(profile?.full_name ?? "").trim().split(/\s+/)[0];
  try {
    const message = await postMessage({
      operatorId,
      senderKind: "admin",
      senderUserId: auth.user.id,
      senderName: firstName ? `${firstName}, Travel with Hawkins` : "Travel with Hawkins",
      body: incoming.body,
      subject: incoming.subject,
      attachment,
    });
    return NextResponse.json({ success: true, id: message.id });
  } catch (error) {
    if (attachment) await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).remove([attachment.path]);
    logError("Admin message not saved", { operatorId, error: error instanceof Error ? error.message : String(error) });
    return jsonError("Couldn't send the message. Try again.", 500);
  }
}

// PATCH { assignedAdminId?: string | null, resolved?: boolean }
export async function PATCH(request: NextRequest, context: Context) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const { operatorId } = await context.params;
  if (!(await loadConversation(operatorId))) return jsonError("No conversation with this operator yet", 404);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const update: Record<string, unknown> = {};
  if ("assignedAdminId" in body) {
    const id = body.assignedAdminId;
    if (id !== null && (typeof id !== "string" || !UUID.test(id))) return jsonError("Choose a team member", 400);
    update.assigned_admin_id = id;
  }
  if (typeof body.resolved === "boolean") update.resolved_at = body.resolved ? new Date().toISOString() : null;
  if (!Object.keys(update).length) return jsonError("Nothing to change", 400);
  const { error } = await supabaseAdmin.from("operator_conversations").update(update).eq("operator_id", operatorId);
  if (error) return jsonError("Couldn't save the change", 500);
  return NextResponse.json({ success: true });
}
