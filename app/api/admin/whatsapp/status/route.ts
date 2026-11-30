import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAdminUser } from "@/lib/supabaseServer";
import { getWhatsAppStatus } from "@/lib/whatsapp/status";
import { jsonError } from "@/lib/apiResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Live status of the WhatsApp number from Meta (display name, verification,
// green tick, quality, messaging limit). Admins only.
export async function GET(req: NextRequest) {
  const response = NextResponse.next();
  const { authorized, error } = await requireAdminUser(req, response);
  if (!authorized) return jsonError(error || "Unauthorized", 401);
  const status = await getWhatsAppStatus();
  return NextResponse.json({ success: !("error" in status), ...status });
}
