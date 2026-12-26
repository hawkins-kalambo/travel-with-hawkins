import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError } from "@/lib/logger";
import { earningTrips, type EarningTrip } from "@/lib/ambassadorEarnings";
import { readPayPlan, type PayPlan } from "@/lib/ambassadorPay";
import { routeEnds, type NamedRoute } from "@/lib/routeNames";

/**
 * What a booking on each active route earns an ambassador, from the same
 * commission the booking itself uses. Null when it can't be loaded.
 */
export async function loadEarningTrips(): Promise<EarningTrip[] | null> {
  const { data, error } = await supabaseAdmin
    .from("routes")
    .select("origin_district, destination_district, direction, commission_amount, commission_type, university:universities(name, status), operator:operators(status, is_test)")
    .eq("status", "active");
  if (error) {
    logError("Ambassador trips could not be loaded", { error: error.message });
    return null;
  }
  const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;
  const bookable = (data ?? []).filter((route) => {
    const operator = one(route.operator);
    const university = one(route.university);
    return (!operator || (operator.status === "active" && operator.is_test !== true)) && (!university || university.status === "active");
  });
  return earningTrips(bookable.map((route) => ({
    ...routeEnds(route as NamedRoute),
    type: route.commission_type === "percentage" ? "percentage" as const : "fixed" as const,
    amount: Number(route.commission_amount) || 0,
  })));
}

/** When ambassadors are paid. Every fortnight, until the team sets a day in Admin. */
export async function loadPayPlan(): Promise<PayPlan> {
  const { data } = await supabaseAdmin.from("settings").select("referral_program").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return readPayPlan((data?.referral_program as Record<string, unknown> | null)?.pay);
}
