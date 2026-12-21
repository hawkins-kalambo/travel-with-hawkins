import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError } from "@/lib/logger";
import { countUnread, loadConversation, loadThread, postMessage, readIncoming, storeAttachment, ATTACHMENT_BUCKET } from "@/lib/operatorMessages";

// The operator's conversation with the Travel with Hawkins team.
//   GET               the messages (marks them read)
//   GET ?peek=1       just the unread count, for the badge (marks the portal as open)
//   POST              a new message: JSON { body, subject? } or a form with an optional file

export async function GET(request: NextRequest) {
  const auth = await requireOperatorUser(request, NextResponse.next());
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const now = new Date().toISOString();
  const conversation = await loadConversation(auth.operatorId);

  if (request.nextUrl.searchParams.get("peek") === "1") {
    if (conversation) await supabaseAdmin.from("operator_conversations").update({ operator_last_seen_at: now }).eq("operator_id", auth.operatorId);
    const unread = conversation ? await countUnread(auth.operatorId, "operator", conversation.operator_last_read_at) : 0;
    return NextResponse.json({ success: true, unread }, { headers: { "Cache-Control": "no-store" } });
  }

  const messages = await loadThread(auth.operatorId);
  if (conversation) {
    await supabaseAdmin.from("operator_conversations").update({ operator_last_read_at: now, operator_last_seen_at: now }).eq("operator_id", auth.operatorId);
  }
  return NextResponse.json({ success: true, messages, unread: 0 }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const auth = await requireOperatorUser(request, NextResponse.next());
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const incoming = await readIncoming(request);
  if (!incoming.ok) return jsonError(incoming.error, 400);

  let attachment = null;
  if (incoming.file) {
    try {
      attachment = await storeAttachment(auth.operatorId, incoming.file);
    } catch (error) {
      logError("Operator message attachment upload failed", { operatorId: auth.operatorId, error: error instanceof Error ? error.message : String(error) });
      return jsonError("Couldn't upload the file. Try again.", 500);
    }
  }

  const { data: profile } = await supabaseAdmin.from("profiles").select("full_name, email").eq("id", auth.user.id).maybeSingle();
  try {
    const message = await postMessage({
      operatorId: auth.operatorId,
      senderKind: "operator",
      senderUserId: auth.user.id,
      senderName: (profile?.full_name as string | null) || (profile?.email as string | null) || "Operator",
      body: incoming.body,
      subject: incoming.subject,
      attachment,
    });
    return NextResponse.json({ success: true, id: message.id });
  } catch (error) {
    if (attachment) await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).remove([attachment.path]);
    logError("Operator message not saved", { operatorId: auth.operatorId, error: error instanceof Error ? error.message : String(error) });
    return jsonError("Couldn't send the message. Try again.", 500);
  }
}
