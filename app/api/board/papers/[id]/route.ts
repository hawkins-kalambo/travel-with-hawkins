import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { PAPERS_BUCKET, requireAdvisor } from "@/lib/boardServer";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// Opens a board paper: marks it as read for an advisor, then goes to a link
// to the private file that works for one minute.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireAdvisor(request);
  if (!access.ok && !(await requireAdminUser(request, NextResponse.next())).authorized) {
    return access.status === 401 ? NextResponse.redirect(new URL("/board/login", request.url)) : jsonError(access.error, access.status);
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonError("Paper not found", 404);
  const { data: paper } = await supabaseAdmin.from("board_papers").select("id, file_path").eq("id", id).maybeSingle();
  if (!paper) return jsonError("Paper not found", 404);
  const { data: link, error } = await supabaseAdmin.storage.from(PAPERS_BUCKET).createSignedUrl(paper.file_path, 60);
  if (error || !link?.signedUrl) return jsonError("We could not open this paper. Try again shortly.", 500);
  if (access.ok) await supabaseAdmin.from("board_paper_reads").upsert({ paper_id: id, advisor_id: access.advisor.id }, { onConflict: "paper_id,advisor_id" });
  return NextResponse.redirect(link.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
