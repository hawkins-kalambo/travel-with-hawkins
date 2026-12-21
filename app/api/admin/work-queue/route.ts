import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { buildWorkQueue } from "@/lib/adminWorkQueue";

// GET /api/admin/work-queue — everything waiting for the admin team, plus
// this week's figures. The admin home page asks every 30 seconds.
export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const queue = await buildWorkQueue();
  return NextResponse.json({ success: true, ...queue }, { headers: { "Cache-Control": "no-store" } });
}
