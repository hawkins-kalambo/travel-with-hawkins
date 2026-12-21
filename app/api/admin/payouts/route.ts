import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadAllBalances, loadOperatorEarnings } from "@/lib/operatorEarnings";
import { postMessage } from "@/lib/operatorMessages";
import { logError } from "@/lib/logger";

// Admin: what each operator is owed, and recording payments to them.
//   GET                     every operator with an account: due, earned, paid, last payout
//   GET ?operatorId=<id>    one operator's statement (same as their Earnings tab)
//   POST { operatorId, amount, method, reference, paidAt?, note? }  record a payout

const METHODS = new Set(["airtel_money", "tnm_mpamba", "bank_transfer", "cash", "other"]);
const METHOD_NAMES: Record<string, string> = { airtel_money: "Airtel Money", tnm_mpamba: "TNM Mpamba", bank_transfer: "bank transfer", cash: "cash", other: "payment" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const operatorId = request.nextUrl.searchParams.get("operatorId");
  if (operatorId) {
    if (!UUID.test(operatorId)) return jsonError("Operator not found", 404);
    const earnings = await loadOperatorEarnings(operatorId);
    if (!earnings) return jsonError("Unable to load the statement", 500);
    return NextResponse.json({ success: true, ...earnings }, { headers: { "Cache-Control": "no-store" } });
  }

  const [balances, operators] = await Promise.all([
    loadAllBalances(),
    supabaseAdmin.from("operators").select("id, display_name, status, contact_phone, paychangu_connect_status").order("display_name"),
  ]);
  return NextResponse.json(
    {
      success: true,
      operators: (operators.data ?? []).map((o) => {
        const b = balances.get(String(o.id));
        return { id: o.id, name: o.display_name, status: o.status, contactPhone: o.contact_phone, due: b?.due ?? 0, earned: b?.earned ?? 0, paidOut: b?.paidOut ?? 0, lastPayoutAt: b?.lastPayoutAt ?? null };
      }),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const operatorId = typeof body.operatorId === "string" ? body.operatorId : "";
  const amount = Math.round(Number(body.amount));
  const method = typeof body.method === "string" ? body.method : "";
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
  const paidAt = typeof body.paidAt === "string" && !Number.isNaN(Date.parse(body.paidAt)) ? new Date(body.paidAt).toISOString() : new Date().toISOString();

  if (!UUID.test(operatorId)) return jsonError("Choose an operator", 400);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return jsonError("Enter the amount paid, in kwacha", 400);
  if (!METHODS.has(method)) return jsonError("Choose how it was paid", 400);
  if (reference.length < 2 || reference.length > 120) return jsonError("Enter the transaction reference, so it can be checked later", 400);
  if (Date.parse(paidAt) > Date.now() + 5 * 60_000) return jsonError("The payment date can't be in the future", 400);

  const { data: operator } = await supabaseAdmin.from("operators").select("id, display_name").eq("id", operatorId).maybeSingle();
  if (!operator) return jsonError("Operator not found", 404);

  const { data: payout, error } = await supabaseAdmin
    .from("operator_payouts")
    .insert({ operator_id: operatorId, amount, method, reference, note, paid_at: paidAt, recorded_by: auth.user.id })
    .select("id, amount, method, reference, note, paid_at")
    .single();
  if (error) {
    if (error.code === "23505") return jsonError("A payout with this reference is already recorded", 409);
    logError("Operator payout not saved", { operatorId, error: error.message });
    return jsonError("Couldn't save the payout", 500);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: auth.role ?? "admin",
    action: "record_operator_payout",
    entity_type: "operator_payout",
    entity_id: payout.id,
    new_value: { operatorId, amount, method, reference },
  });

  // Tell the operator (in Messages, and by SMS if they're not in the portal).
  try {
    await postMessage({
      operatorId,
      senderKind: "system",
      senderName: "Travel with Hawkins",
      body: `Payment sent: MWK ${amount.toLocaleString("en-US")} by ${METHOD_NAMES[method]}, reference ${reference}. See Earnings for your statement.`,
      alert: true,
    });
  } catch (err) {
    logError("Payout message to operator failed", { operatorId, error: err instanceof Error ? err.message : String(err) });
  }

  return NextResponse.json({ success: true, payout });
}
