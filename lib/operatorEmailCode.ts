import "server-only";

import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { buildOtpEmailHtml } from "@/lib/customerEmail";
import { logError } from "@/lib/logger";
import { isRateLimited } from "@/lib/rateLimit";
import { sendEmail } from "@/lib/resend";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// The 6-digit code a new operator enters to prove their email, before their
// account can sign in. One live code per account (operator_email_codes).

const TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;

function hashCode(userId: string, code: string): string {
  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

/** Saves a new code (replacing any earlier one) and emails it. */
export async function sendOperatorEmailCode(input: { userId: string; email: string; fullName: string }): Promise<boolean> {
  const email = input.email.trim().toLowerCase();
  if (await isRateLimited(`operator-email-code:${email}`, 600, 3)) return false;

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const { error } = await supabaseAdmin.from("operator_email_codes").upsert(
    {
      user_id: input.userId,
      code_hash: hashCode(input.userId, code),
      expires_at: new Date(Date.now() + TTL_MINUTES * 60_000).toISOString(),
      attempts: 0,
      consumed_at: null,
      created_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) {
    logError("Operator email code not saved", { error: error.message });
    return false;
  }

  const sent = await sendEmail({
    to: email,
    subject: "Your Travel with Hawkins operator code",
    html: buildOtpEmailHtml({ fullName: input.fullName, otp: code }),
  });
  return sent.success;
}

/** An operator account that still has to prove its email, or null. */
async function findUnverifiedOperator(email: string): Promise<{ userId: string; fullName: string } | null> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, role")
    .eq("email", email.trim().toLowerCase())
    .eq("role", "operator_staff")
    .limit(1)
    .maybeSingle();
  if (!profile) return null;
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(String(profile.id));
  if (error || !data.user || data.user.email_confirmed_at) return null;
  return { userId: String(profile.id), fullName: String(profile.full_name || "there") };
}

/** Sends another code if the account needs one. Never says whether it did. */
export async function resendOperatorEmailCode(email: string): Promise<void> {
  const account = await findUnverifiedOperator(email);
  if (account) await sendOperatorEmailCode({ ...account, email });
}

const WRONG_CODE = "That code isn't right or has expired. Check it, or send a new one.";

export async function verifyOperatorEmailCode(email: string, code: string): Promise<{ success: true } | { success: false; error: string }> {
  const account = await findUnverifiedOperator(email);
  if (!account) return { success: false, error: WRONG_CODE };

  const { data: row } = await supabaseAdmin
    .from("operator_email_codes")
    .select("code_hash, expires_at, attempts, consumed_at")
    .eq("user_id", account.userId)
    .maybeSingle();
  if (!row || row.consumed_at || Number(row.attempts) >= MAX_ATTEMPTS || Date.parse(String(row.expires_at)) < Date.now()) {
    return { success: false, error: WRONG_CODE };
  }

  // Use up one attempt before looking at the code, so guesses sent at the
  // same moment can't share an attempt.
  const { data: claimed } = await supabaseAdmin
    .from("operator_email_codes")
    .update({ attempts: Number(row.attempts) + 1 })
    .eq("user_id", account.userId)
    .eq("attempts", row.attempts)
    .eq("code_hash", row.code_hash)
    .select("user_id")
    .maybeSingle();
  if (!claimed) return { success: false, error: WRONG_CODE };

  const expected = Buffer.from(String(row.code_hash), "hex");
  const given = Buffer.from(hashCode(account.userId, code.trim()), "hex");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { success: false, error: WRONG_CODE };

  const { error: confirmError } = await supabaseAdmin.auth.admin.updateUserById(account.userId, { email_confirm: true });
  if (confirmError) {
    logError("Operator email could not be confirmed", { error: confirmError.message });
    return { success: false, error: "We couldn't confirm your email right now. Please try again." };
  }
  const { error: consumeError } = await supabaseAdmin
    .from("operator_email_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("user_id", account.userId);
  if (consumeError) logError("Operator email code not marked as used", { error: consumeError.message });
  return { success: true };
}
