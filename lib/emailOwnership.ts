import "server-only";

import { normalizeMalawiPhone } from "@/lib/phoneNumbers";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Has this person shown that the email on their account is theirs?
//
// Several screens match records by the signed-in person's email (bookings,
// ambassador rows, applications). That is only safe when the address has been
// checked, and "confirmed" in Supabase Auth doesn't say so: operator staff are
// created as confirmed, and a customer who enters an SMS code proves a phone,
// not an email.
//
//   Google sign-in                          -> checked by Google
//   an emailed code was entered             -> checked by us
//   other customer and operator accounts    -> not checked
//   accounts made by our team (ambassadors) -> trusted, as before
type AccountLike = { id: string; app_metadata?: Record<string, unknown> | null };

const SELF_SERVICE_ROLES = new Set(["customer", "operator_staff"]);

export async function emailIsProven(user: AccountLike): Promise<boolean> {
  const providers = user.app_metadata?.providers;
  if (Array.isArray(providers) && providers.includes("google")) return true;

  const [customerCode, operatorCode, profile] = await Promise.all([
    supabaseAdmin
      .from("customer_email_otps")
      .select("id")
      .eq("customer_id", user.id)
      .eq("channel", "email")
      .not("consumed_at", "is", null)
      .limit(1)
      .maybeSingle(),
    supabaseAdmin.from("operator_email_codes").select("user_id").eq("user_id", user.id).not("consumed_at", "is", null).maybeSingle(),
    supabaseAdmin.from("profiles").select("role").eq("id", user.id).maybeSingle(),
  ]);
  if (customerCode.data || operatorCode.data) return true;
  // Can't tell what kind of account it is: don't trust the address.
  if (profile.error) return false;
  return !SELF_SERVICE_ROLES.has(String(profile.data?.role ?? ""));
}

/** The phone a customer proved with an SMS code, in the two ways bookings store it. */
export async function provenPhones(userId: string): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("customer_email_otps")
    .select("phone")
    .eq("customer_id", userId)
    .eq("channel", "sms")
    .not("consumed_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const phone = normalizeMalawiPhone(data?.phone);
  return phone ? [phone, `0${phone.slice(4)}`] : [];
}
