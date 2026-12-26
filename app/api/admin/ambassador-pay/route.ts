import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { jsonError } from "@/lib/apiResponse";
import { logError } from "@/lib/logger";
import { attachBookingPaymentStatus } from "@/lib/bookingPaymentStatus";
import { publishCommunicationEvent } from "@/lib/communicationEngine";
import { rateProblem, readPayPlan } from "@/lib/ambassadorPay";
import { routeEnds, type NamedRoute } from "@/lib/routeNames";

// What ambassadors earn, and paying them (Admin, Ambassador pay).
//   GET                                          -> rates, commissions, pay days
//   PATCH { action: "rate", routeIds, type, amount }   what a trip pays, for new bookings
//   PATCH { action: "payday", everyDays, firstDay, how }
//   PATCH { action: "pay", ambassadorId, referralIds } money sent, marked as paid
// One commission's own amount or status is changed in /api/commissions.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idList = (value: unknown, most: number) => (Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && UUID.test(id)))].slice(0, most) : []);
const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;

async function settingsRow() {
  const { data, error } = await supabaseAdmin.from("settings").select("id, booking_fee, referral_program").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data as { id: string; booking_fee: number | null; referral_program: Record<string, unknown> | null } | null;
}

export async function GET(request: NextRequest) {
  const admin = await requireAdminUser(request, NextResponse.next());
  if (!admin.authorized) return jsonError(admin.error || "Unauthorized", 401);
  try {
    const [routes, referrals, settings] = await Promise.all([
      supabaseAdmin
        .from("routes")
        .select("id, origin_district, destination_district, direction, fare, status, commission_amount, commission_type, university:universities(name), operator:operators(display_name, is_test)")
        .order("origin_district", { ascending: true }),
      supabaseAdmin
        .from("referrals")
        .select("id, booking_id, customer_name, route, travel_date, commission_amount, commission_status, created_at, approved_at, paid_at, ambassador_id, ambassadors(id, full_name, phone, whatsapp_number, referral_code, status)")
        .order("created_at", { ascending: false })
        .limit(1000),
      settingsRow(),
    ]);
    if (routes.error) throw routes.error;
    if (referrals.error) throw referrals.error;
    const rows = await attachBookingPaymentStatus((referrals.data ?? []) as unknown as Record<string, unknown>[]);
    return NextResponse.json({
      success: true,
      bookingFee: Number(settings?.booking_fee) || 0,
      pay: readPayPlan(settings?.referral_program?.pay),
      routes: (routes.data ?? []).map((route) => {
        const operator = one(route.operator);
        return {
          id: route.id,
          ...routeEnds(route as NamedRoute),
          company: operator?.display_name ?? null,
          test: operator?.is_test === true,
          active: route.status === "active",
          fare: Number(route.fare) || 0,
          type: route.commission_type === "percentage" ? "percentage" : "fixed",
          amount: Number(route.commission_amount) || 0,
        };
      }),
      referrals: rows.map(({ ambassadors, ...row }) => ({ ...row, ambassador: one(ambassadors as Record<string, unknown> | null) })),
    });
  } catch (error) {
    logError("Ambassador pay could not be loaded", { error: error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error) });
    return jsonError("We could not load ambassador pay. Try again.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdminUser(request, NextResponse.next());
  if (!admin.authorized || !admin.user) return jsonError(admin.error || "Unauthorized", 401);
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const log = (action: string, entity_type: string, entity_id: string, previous_value: unknown, new_value: unknown) =>
    supabaseAdmin.from("audit_logs").insert({ actor_user_id: admin.user!.id, actor_role: "admin", action, entity_type, entity_id, previous_value, new_value });

  if (body.action === "rate") {
    const ids = idList(body.routeIds, 20);
    if (!ids.length) return jsonError("Choose a trip", 400);
    const { data: before, error } = await supabaseAdmin.from("routes").select("id, fare, commission_amount, commission_type").in("id", ids);
    if (error) return jsonError("We could not load this trip. Try again.", 500);
    if (before?.length !== ids.length) return jsonError("We could not find this trip", 404);
    const wrong = rateProblem({ type: body.type, amount: body.amount }, Math.min(...before.map((route) => Number(route.fare) || 0)));
    if (wrong) return jsonError(wrong, 400);
    const rate = { commission_type: body.type as string, commission_amount: Number(body.amount) };
    const { error: failed } = await supabaseAdmin.from("routes").update(rate).in("id", ids);
    if (failed) return jsonError("We could not save the rate. Try again.", 500);
    for (const route of before) await log("ambassador_rate_changed", "route", String(route.id), { commission_type: route.commission_type, commission_amount: route.commission_amount }, rate);
    // The public application page says what a booking earns.
    revalidatePath("/apply");
    revalidatePath("/ambassador/apply");
    return NextResponse.json({ success: true });
  }

  if (body.action === "payday") {
    const pay = readPayPlan(body);
    if (Number(body.everyDays) !== pay.everyDays) return jsonError("Choose how often you pay", 400);
    if (body.firstDay && !pay.firstDay) return jsonError("Check the date", 400);
    try {
      const settings = await settingsRow();
      if (!settings) return jsonError("Settings are missing", 500);
      const { error } = await supabaseAdmin.from("settings").update({ referral_program: { ...(settings.referral_program ?? {}), pay } }).eq("id", settings.id);
      if (error) throw error;
      await log("ambassador_pay_day_changed", "settings", settings.id, settings.referral_program?.pay ?? null, pay);
    } catch {
      return jsonError("We could not save the pay day. Try again.", 500);
    }
    revalidatePath("/apply");
    revalidatePath("/ambassador/apply");
    return NextResponse.json({ success: true, pay });
  }

  if (body.action === "pay") {
    const ids = idList(body.referralIds, 200);
    const ambassadorId = typeof body.ambassadorId === "string" && UUID.test(body.ambassadorId) ? body.ambassadorId : null;
    if (!ambassadorId || !ids.length) return jsonError("Choose who you paid", 400);
    // Only approved ones of this ambassador, so a second tap pays nobody twice.
    const { data: paid, error } = await supabaseAdmin
      .from("referrals")
      .update({ commission_status: "paid", paid_at: new Date().toISOString() })
      .in("id", ids)
      .eq("ambassador_id", ambassadorId)
      .eq("commission_status", "approved")
      .select("id, booking_id, commission_amount");
    if (error) return jsonError("We could not mark this as paid. Try again.", 500);
    if (!paid?.length) return jsonError("This was marked as paid already.", 409);
    const total = paid.reduce((sum, row) => sum + (Number(row.commission_amount) || 0), 0);
    await log("ambassador_paid", "ambassador", ambassadorId, null, { total, referrals: paid.map((row) => row.id) });
    try {
      const { data: ambassador } = await supabaseAdmin.from("ambassadors").select("user_id").eq("id", ambassadorId).maybeSingle();
      await publishCommunicationEvent({ type: "commission_paid", actor_id: admin.user.id, payload: { profile_id: ambassador?.user_id ?? undefined, ambassador_id: ambassadorId, commission_amount: total, referral_id: String(paid[0].id) } });
    } catch (problem) {
      logError("Ambassador was not told about the payment", { ambassadorId, error: problem instanceof Error ? problem.message : String(problem) });
    }
    return NextResponse.json({ success: true, paid: paid.length, total });
  }

  return jsonError("Unknown action", 400);
}
