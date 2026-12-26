import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { signOperatorImages } from "@/lib/operatorMedia";
import { logError } from "@/lib/logger";

// GET /api/partners — public. The operators the admin chose to show on the
// home page (active, with an approved logo), in the order they were added,
// plus a few real figures for the section. Logo links last three hours; the
// response is cached for 15 minutes.
export async function GET() {
  const [partners, routes] = await Promise.all([
    supabaseAdmin
      .from("operators")
      .select("id, display_name, logo_path, homepage_added_at")
      .eq("show_on_homepage", true)
      .eq("status", "active")
      .not("logo_path", "is", null)
      .order("homepage_added_at", { ascending: true })
      .limit(60),
    supabaseAdmin.from("routes").select("origin_district, destination_district, operator:operators(status)").eq("status", "active").limit(1000),
  ]);
  if (partners.error) {
    logError("Partners list failed", { error: partners.error.message });
    return NextResponse.json({ success: false, partners: [] }, { status: 500 });
  }
  const rows = partners.data ?? [];
  const urls = await signOperatorImages(rows.map((r) => String(r.logo_path)), 3 * 3600);
  // Only what customers can book: not the routes of a paused company.
  const live = (routes.data ?? []).filter((r) => {
    const operator = r.operator as unknown as { status?: string } | null;
    return !operator || operator.status === "active";
  });
  const towns = new Set<string>();
  for (const r of live) {
    if (r.origin_district) towns.add(String(r.origin_district).trim().toLowerCase());
    if (r.destination_district) towns.add(String(r.destination_district).trim().toLowerCase());
  }
  return NextResponse.json(
    {
      success: true,
      partners: rows
        .map((r) => ({ id: r.id, name: r.display_name, logoUrl: urls.get(String(r.logo_path)) ?? null }))
        .filter((p) => p.logoUrl),
      stats: { routes: live.length, towns: towns.size },
    },
    { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800" } }
  );
}
