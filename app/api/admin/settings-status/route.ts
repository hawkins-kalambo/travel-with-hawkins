import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { checkAiServices } from "@/lib/whatsapp/ai/chatClient";

// GET /api/admin/settings-status — what the Settings page shows besides the
// editable values: whether each outside service is set up (yes/no only,
// never a key), who changed each section last, and, with ?ai=1, a live check
// of the AI services.

function set(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function maskPhone(value: string | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 6 ? `ending ${digits.slice(-3)}` : null;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const [settingsLog, flagLog] = await Promise.all([
    supabaseAdmin.from("audit_logs").select("actor_user_id, created_at").eq("entity_type", "settings").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from("audit_logs").select("actor_user_id, created_at").eq("entity_type", "feature_flag").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const actorIds = [settingsLog.data?.actor_user_id, flagLog.data?.actor_user_id].filter((id): id is string => typeof id === "string");
  const { data: people } = actorIds.length
    ? await supabaseAdmin.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const nameOf = (id: unknown) => {
    const person = (people ?? []).find((p) => p.id === id);
    return person ? person.full_name || person.email || "An admin" : id ? "An admin" : null;
  };
  const lastChange = (row: { actor_user_id?: unknown; created_at?: unknown } | null) =>
    row ? { by: nameOf(row.actor_user_id), at: String(row.created_at) } : null;

  const ai = request.nextUrl.searchParams.get("ai") === "1" ? await checkAiServices() : null;

  return NextResponse.json(
    {
      success: true,
      lastChanged: { fees: lastChange(settingsLog.data), services: lastChange(flagLog.data) },
      services: {
        sms: set("AFRICASTALKING_USERNAME") && set("AFRICASTALKING_API_KEY"),
        smsSandbox: process.env.AFRICASTALKING_USERNAME?.trim().toLowerCase() === "sandbox",
        adminAlertPhone: maskPhone(process.env.ADMIN_NOTIFICATION_PHONE),
        email: set("RESEND_API_KEY"),
        payments: set("PAYCHANGU_SECRET_KEY"),
        whatsapp: set("WHATSAPP_ACCESS_TOKEN") && process.env.WHATSAPP_BOT_ENABLED?.trim().toLowerCase() === "true",
        aiProviders: [set("GEMINI_API_KEY") ? "Google Gemini" : null, set("WHATSAPP_AI_PROVIDER") ? "Groq (backup)" : null].filter(Boolean),
      },
      ai,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
