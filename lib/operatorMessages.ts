import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError } from "@/lib/logger";
import { sendAdminOperatorMessageAlertSms, sendOperatorMessageAlertSms } from "@/lib/africasTalking";

// One conversation per operator with the Travel with Hawkins team.
// Operators and admins write messages; approvals and requests for changes
// are written in as "system" entries so each operator has one history.

export type SenderKind = "operator" | "admin" | "system";
export type SubjectKind = "route" | "vehicle" | "trip" | "booking";
export type MessageSubject = { kind: SubjectKind; id: string; label: string };

export type MessageRow = {
  id: string;
  operator_id: string;
  sender_kind: SenderKind;
  sender_user_id: string | null;
  sender_name: string | null;
  body: string;
  subject_kind: SubjectKind | null;
  subject_id: string | null;
  subject_label: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  created_at: string;
};

export type ConversationRow = {
  operator_id: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_sender_kind: SenderKind | null;
  operator_last_read_at: string | null;
  admin_last_read_at: string | null;
  operator_last_seen_at: string | null;
  admin_last_seen_at: string | null;
  operator_alerted_at: string | null;
  admin_alerted_at: string | null;
  assigned_admin_id: string | null;
  resolved_at: string | null;
};

export const MESSAGE_COLUMNS =
  "id, operator_id, sender_kind, sender_user_id, sender_name, body, subject_kind, subject_id, subject_label, attachment_path, attachment_name, attachment_type, created_at";
export const ATTACHMENT_BUCKET = "operator-message-files";
export const ATTACHMENT_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_BODY_CHARS = 4000;
const SUBJECT_KINDS = new Set<SubjectKind>(["route", "vehicle", "trip", "booking"]);

// Someone counts as "looking" if their page asked for news in the last few
// minutes (the portal and admin page check every 30 seconds).
const AWAY_AFTER_MS = 5 * 60_000;
// After an SMS, don't send another until they've read the messages, or for
// three hours, whichever comes first.
const REALERT_AFTER_MS = 3 * 60 * 60_000;

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://travelwithhawkins.com").replace(/\/+$/, "");
}

export function parseSubject(raw: unknown): MessageSubject | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const kind = typeof value.kind === "string" ? (value.kind as SubjectKind) : null;
  const id = typeof value.id === "string" ? value.id.trim().slice(0, 80) : "";
  const label = typeof value.label === "string" ? value.label.replace(/\s+/g, " ").trim().slice(0, 160) : "";
  if (!kind || !SUBJECT_KINDS.has(kind) || !id || !label) return null;
  return { kind, id, label };
}

/** Whether `side` should get an SMS now: away from the page, and not texted since they last read. */
export function shouldAlert(seenAt: string | null, alertedAt: string | null, readAt: string | null, now = Date.now()): boolean {
  if (seenAt && now - Date.parse(seenAt) < AWAY_AFTER_MS) return false;
  if (!alertedAt) return true;
  const alerted = Date.parse(alertedAt);
  if (readAt && Date.parse(readAt) > alerted) return true;
  return now - alerted > REALERT_AFTER_MS;
}

export async function loadConversation(operatorId: string): Promise<ConversationRow | null> {
  const { data } = await supabaseAdmin.from("operator_conversations").select("*").eq("operator_id", operatorId).maybeSingle();
  return (data as ConversationRow | null) ?? null;
}

async function ensureConversation(operatorId: string): Promise<ConversationRow | null> {
  const existing = await loadConversation(operatorId);
  if (existing) return existing;
  const { data, error } = await supabaseAdmin.from("operator_conversations").insert({ operator_id: operatorId }).select("*").maybeSingle();
  if (error) {
    // Two first messages at once: the other insert won.
    return loadConversation(operatorId);
  }
  return data as ConversationRow;
}

function preview(body: string, attachmentName: string | null): string {
  const text = body.replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, 140);
  return attachmentName ? `Attachment: ${attachmentName}`.slice(0, 140) : "";
}

export type NewMessage = {
  operatorId: string;
  senderKind: SenderKind;
  senderUserId?: string | null;
  senderName?: string | null;
  body: string;
  subject?: MessageSubject | null;
  attachment?: { path: string; name: string; type: string } | null;
  /** System entries already email the operator, so they skip the SMS. */
  alert?: boolean;
};

export async function postMessage(input: NewMessage): Promise<MessageRow> {
  const conversation = await ensureConversation(input.operatorId);
  const { data, error } = await supabaseAdmin
    .from("operator_messages")
    .insert({
      operator_id: input.operatorId,
      sender_kind: input.senderKind,
      sender_user_id: input.senderUserId ?? null,
      sender_name: input.senderName?.slice(0, 120) ?? null,
      body: input.body.slice(0, MAX_BODY_CHARS),
      subject_kind: input.subject?.kind ?? null,
      subject_id: input.subject?.id ?? null,
      subject_label: input.subject?.label ?? null,
      attachment_path: input.attachment?.path ?? null,
      attachment_name: input.attachment?.name ?? null,
      attachment_type: input.attachment?.type ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Message not saved");
  const message = data as unknown as MessageRow;

  const now = message.created_at;
  const update: Record<string, unknown> = {
    last_message_at: now,
    last_message_preview: preview(message.body, message.attachment_name),
    last_sender_kind: message.sender_kind,
  };
  // The writer has seen everything up to their own message.
  if (input.senderKind === "operator") {
    update.operator_last_read_at = now;
    update.operator_last_seen_at = now;
    update.resolved_at = null; // a new question reopens the conversation
  }
  if (input.senderKind === "admin") {
    update.admin_last_read_at = now;
    update.admin_last_seen_at = now;
  }
  await supabaseAdmin.from("operator_conversations").update(update).eq("operator_id", input.operatorId);

  if (input.alert !== false && conversation) {
    await alertOtherSide(input.operatorId, input.senderKind, conversation).catch((err) =>
      logError("Operator message alert failed", { operatorId: input.operatorId, error: err instanceof Error ? err.message : String(err) })
    );
  }
  return message;
}

async function alertOtherSide(operatorId: string, senderKind: SenderKind, conversation: ConversationRow): Promise<void> {
  const stamp = new Date().toISOString();
  if (senderKind === "operator") {
    if (!shouldAlert(conversation.admin_last_seen_at, conversation.admin_alerted_at, conversation.admin_last_read_at)) return;
    const { data: operator } = await supabaseAdmin.from("operators").select("display_name").eq("id", operatorId).maybeSingle();
    const result = await sendAdminOperatorMessageAlertSms({
      operatorName: String(operator?.display_name ?? "An operator"),
      url: `${appUrl()}/admin/operator-messages?operator=${operatorId}`,
    });
    if (result.attempted) await supabaseAdmin.from("operator_conversations").update({ admin_alerted_at: stamp }).eq("operator_id", operatorId);
    return;
  }
  if (!shouldAlert(conversation.operator_last_seen_at, conversation.operator_alerted_at, conversation.operator_last_read_at)) return;
  const { data: operator } = await supabaseAdmin.from("operators").select("contact_phone").eq("id", operatorId).maybeSingle();
  const phone = typeof operator?.contact_phone === "string" ? operator.contact_phone : "";
  if (!phone) return;
  const result = await sendOperatorMessageAlertSms({ phone, url: `${appUrl()}/operator#messages` });
  if (result.attempted) await supabaseAdmin.from("operator_conversations").update({ operator_alerted_at: stamp }).eq("operator_id", operatorId);
}

/**
 * Writes an approval, request for changes or other decision into the
 * operator's conversation. Never throws: the decision itself already happened.
 */
export async function recordSystemMessage(operatorId: string, body: string, subject?: MessageSubject | null): Promise<void> {
  try {
    await postMessage({ operatorId, senderKind: "system", senderName: "Travel with Hawkins", body, subject: subject ?? null, alert: false });
  } catch (error) {
    logError("Could not record a system message for the operator", { operatorId, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Unread count for one side. */
export async function countUnread(operatorId: string, side: "operator" | "admin", readAt: string | null): Promise<number> {
  let query = supabaseAdmin.from("operator_messages").select("id", { count: "exact", head: true }).eq("operator_id", operatorId);
  query = side === "operator" ? query.neq("sender_kind", "operator") : query.eq("sender_kind", "operator");
  if (readAt) query = query.gt("created_at", readAt);
  const { count } = await query;
  return count ?? 0;
}

export type MessageView = {
  id: string;
  senderKind: SenderKind;
  senderName: string | null;
  body: string;
  subject: MessageSubject | null;
  attachment: { name: string; type: string; url: string | null } | null;
  createdAt: string;
};

/** The latest messages, oldest first, with short-lived links to attachments. */
export async function loadThread(operatorId: string, limit = 100): Promise<MessageView[]> {
  const { data } = await supabaseAdmin
    .from("operator_messages")
    .select(MESSAGE_COLUMNS)
    .eq("operator_id", operatorId)
    .order("created_at", { ascending: false })
    .limit(limit);
  const rows = ((data ?? []) as unknown as MessageRow[]).reverse();
  const paths = rows.map((r) => r.attachment_path).filter((p): p is string => Boolean(p));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).createSignedUrls(paths, 600);
    for (const item of signed ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  return rows.map((r) => ({
    id: r.id,
    senderKind: r.sender_kind,
    senderName: r.sender_name,
    body: r.body,
    subject: r.subject_kind && r.subject_id && r.subject_label ? { kind: r.subject_kind, id: r.subject_id, label: r.subject_label } : null,
    attachment: r.attachment_path ? { name: r.attachment_name ?? "Attachment", type: r.attachment_type ?? "", url: urls.get(r.attachment_path) ?? null } : null,
    createdAt: r.created_at,
  }));
}

/** Reads a message (and optional attachment) from a form or JSON request. */
export async function readIncoming(request: Request): Promise<
  { ok: true; body: string; subject: MessageSubject | null; file: File | null } | { ok: false; error: string }
> {
  const type = request.headers.get("content-type") ?? "";
  let body = "";
  let subject: MessageSubject | null = null;
  let file: File | null = null;
  if (type.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    if (!form) return { ok: false, error: "Couldn't read the message" };
    body = String(form.get("body") ?? "");
    const rawSubject = form.get("subject");
    if (typeof rawSubject === "string" && rawSubject) {
      try { subject = parseSubject(JSON.parse(rawSubject)); } catch { subject = null; }
    }
    const candidate = form.get("file");
    if (candidate && typeof candidate === "object" && "size" in candidate && (candidate as File).size > 0) file = candidate as File;
  } else {
    const json = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    body = typeof json.body === "string" ? json.body : "";
    subject = parseSubject(json.subject);
  }
  body = body.replace(/\r\n/g, "\n").trim();
  if (body.length > MAX_BODY_CHARS) return { ok: false, error: `Keep messages under ${MAX_BODY_CHARS} characters` };
  if (!body && !file) return { ok: false, error: "Write a message or attach a file" };
  if (file) {
    if (!ATTACHMENT_TYPES[file.type]) return { ok: false, error: "Attach a photo (JPG, PNG, WebP) or a PDF" };
    if (file.size > MAX_ATTACHMENT_BYTES) return { ok: false, error: "Attachments can be up to 5 MB" };
  }
  return { ok: true, body, subject, file };
}

/** Stores an attachment privately under the operator's folder. */
export async function storeAttachment(operatorId: string, file: File): Promise<{ path: string; name: string; type: string }> {
  const extension = ATTACHMENT_TYPES[file.type];
  const path = `${operatorId}/${crypto.randomUUID()}.${extension}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error } = await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).upload(path, bytes, { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  const name = (file.name || `attachment.${extension}`).replace(/[^\w .()-]/g, "_").slice(0, 160);
  return { path, name, type: file.type };
}
