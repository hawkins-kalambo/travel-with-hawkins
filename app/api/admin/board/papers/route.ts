import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { MAX_PAPER_BYTES, PAPERS_BUCKET } from "@/lib/boardServer";
import { logError } from "@/lib/logger";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const uuid = (value: FormDataEntryValue | null) => (typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : null);

// Admin: add a PDF for the board. Form fields: file, title, meetingId, voteId.
export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const title = String(form?.get("title") ?? "").trim().slice(0, 160);
  if (!(file instanceof File) || title.length < 2) return jsonError("Choose a PDF and give it a title", 400);
  if (file.size > MAX_PAPER_BYTES) return jsonError("The PDF is larger than 4 MB", 400);
  const bytes = Buffer.from(await file.arrayBuffer());
  // Go by the contents, not the name.
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return jsonError("Only PDF files can be added", 400);

  const path = `${randomUUID()}.pdf`;
  const upload = await supabaseAdmin.storage.from(PAPERS_BUCKET).upload(path, bytes, { contentType: "application/pdf", upsert: false });
  if (upload.error) {
    logError("Board paper upload failed", { error: upload.error.message });
    return jsonError("The PDF was not saved. Try again.", 500);
  }
  const { data, error } = await supabaseAdmin.from("board_papers").insert({ title, file_path: path, meeting_id: uuid(form?.get("meetingId") ?? null), vote_id: uuid(form?.get("voteId") ?? null) }).select("id").single();
  if (error || !data) {
    await supabaseAdmin.storage.from(PAPERS_BUCKET).remove([path]);
    return jsonError("The paper was not saved. Try again.", 500);
  }
  await supabaseAdmin.from("audit_logs").insert({ actor_user_id: auth.user.id, actor_role: auth.role ?? "admin", action: "board_paper_add", entity_type: "board_paper", entity_id: data.id, new_value: { title } });
  return NextResponse.json({ success: true });
}
