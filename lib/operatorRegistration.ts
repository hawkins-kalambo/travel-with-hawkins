import "server-only";

import { randomInt } from "node:crypto";
import { sendOperatorEmailCode } from "@/lib/operatorEmailCode";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type OperatorRegistrationData = {
  legalName: string;
  displayName: string;
  isIndividual: boolean;
  ownerFullName: string;
  ownerEmail: string;
  ownerPhone: string;
  ownerPassword: string;
  ownerConfirmPassword: string;
};

export type OperatorRegistrationResult =
  | { success: true; userId: string; operatorId: string }
  | { success: false; error: string };

// Set when an admin adds the operator from the admin panel instead of the
// operator applying themselves.
export type OperatorRegistrationOptions = {
  createdByAdmin?: { userId: string; role: string; approveNow: boolean };
};

// Letters and digits without look-alikes (0/O, 1/l/I) so the admin can read
// it out or type it into WhatsApp without mistakes.
const TEMP_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

export function generateTemporaryPassword(length = 12): string {
  let password = "";
  for (let index = 0; index < length; index += 1) {
    password += TEMP_PASSWORD_ALPHABET[randomInt(TEMP_PASSWORD_ALPHABET.length)];
  }
  return password;
}

// Registers a new operator organization and its owner account together.
//
// An operator who applies themselves must enter a code sent to their email
// before the account can sign in (lib/operatorEmailCode.ts, sent through
// Resend, not Supabase's own mailer). Without it, anyone could register with
// someone else's address. An operator added by an admin skips the code: the
// admin already knows who they are and passes the password on.
export async function registerOperator(
  data: OperatorRegistrationData,
  options: OperatorRegistrationOptions = {},
): Promise<OperatorRegistrationResult> {
  const admin = options.createdByAdmin;
  const approveNow = Boolean(admin?.approveNow);
  const legalName = data.legalName.trim();
  const displayName = data.displayName.trim();
  const ownerFullName = data.ownerFullName.trim();
  const ownerEmail = data.ownerEmail.trim().toLowerCase();
  const ownerPhone = data.ownerPhone.trim();

  if (!legalName || !displayName || !ownerFullName || !ownerEmail || !ownerPhone) {
    return { success: false, error: "All fields are required" };
  }

  if (data.ownerPassword !== data.ownerConfirmPassword) {
    return { success: false, error: "Passwords do not match" };
  }

  if (data.ownerPassword.length < 8) {
    return { success: false, error: "Password must be at least 8 characters long" };
  }

  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail,
    password: data.ownerPassword,
    email_confirm: Boolean(admin),
    user_metadata: {
      full_name: ownerFullName,
      phone: ownerPhone,
      role: "operator_staff",
    },
  });

  if (authError) {
    return { success: false, error: authError.message };
  }

  const userId = authData.user?.id;
  if (!userId) {
    return { success: false, error: "Failed to create owner account" };
  }

  // Best-effort cleanup if anything after this point fails, so a partial
  // registration doesn't leave an orphaned, unusable auth user behind.
  const rollbackAuthUser = async () => {
    await supabaseAdmin.auth.admin.deleteUser(userId).catch((cleanupError) => {
      console.error("Failed to roll back auth user after operator registration failure", cleanupError);
    });
  };

  const { error: profileError } = await supabaseAdmin.from("profiles").insert({
    id: userId,
    full_name: ownerFullName,
    email: ownerEmail,
    phone: ownerPhone,
    role: "operator_staff",
  });

  if (profileError) {
    await rollbackAuthUser();
    return { success: false, error: "Failed to create owner profile" };
  }

  const { data: operatorRow, error: operatorError } = await supabaseAdmin
    .from("operators")
    .insert({
      legal_name: legalName,
      display_name: displayName,
      is_individual: data.isIndividual,
      contact_name: ownerFullName,
      contact_email: ownerEmail,
      contact_phone: ownerPhone,
      application_status: approveNow ? "approved" : "submitted",
      status: approveNow ? "active" : "draft",
      ...(approveNow && admin ? { approved_at: new Date().toISOString(), approved_by: admin.userId } : {}),
    })
    .select("id")
    .single();

  if (operatorError || !operatorRow) {
    await rollbackAuthUser();
    return { success: false, error: "Failed to create operator application" };
  }

  const operatorId = operatorRow.id as string;

  const { error: membershipError } = await supabaseAdmin.from("operator_memberships").insert({
    operator_id: operatorId,
    user_id: userId,
    staff_role: "owner",
    status: "active",
    assigned_by: admin?.userId ?? userId,
  });

  if (membershipError) {
    await rollbackAuthUser();
    return { success: false, error: "Failed to link owner to operator" };
  }

  // Wave 1 is intercity-only — an operator applies for that service by
  // default. Taxi/car-hire approvals get added when those channels open.
  const { error: serviceApprovalError } = await supabaseAdmin.from("service_approvals").insert({
    operator_id: operatorId,
    service_type: "intercity",
    status: approveNow ? "approved" : "pending",
  });

  if (serviceApprovalError) {
    console.error("Failed to create default service approval", serviceApprovalError);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: admin?.userId ?? userId,
    actor_role: admin?.role ?? "operator_staff",
    action: admin ? "operator_created_by_admin" : "operator_registered",
    entity_type: "operator",
    entity_id: operatorId,
    new_value: {
      legal_name: legalName,
      display_name: displayName,
      application_status: approveNow ? "approved" : "submitted",
      owner_user_id: userId,
    },
    operator_id: operatorId,
  });

  // If the email doesn't go out, the person can ask for a new code.
  if (!admin) await sendOperatorEmailCode({ userId, email: ownerEmail, fullName: ownerFullName });

  return { success: true, userId, operatorId };
}
