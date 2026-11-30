// Turns Meta's answers about the WhatsApp number into plain rows for the admin page.
// Pure (no network), so it can be tested. Same logic as the Welfare Connect site.

export type Tone = "good" | "warn" | "bad" | "info";
export type StatusRow = { label: string; value: string; tone: Tone; hint?: string };

export type PhoneFields = {
  display_phone_number?: string;
  verified_name?: string;
  name_status?: string;
  code_verification_status?: string;
  quality_rating?: string;
  messaging_limit_tier?: string;
  is_official_business_account?: boolean;
};
export type WabaFields = { name?: string; business_verification_status?: string };

const NAME: Record<string, [string, Tone]> = {
  APPROVED: ["Approved", "good"],
  AVAILABLE_WITHOUT_REVIEW: ["Approved", "good"],
  PENDING_REVIEW: ["In review", "warn"],
  DECLINED: ["Rejected", "bad"],
  EXPIRED: ["Expired", "bad"],
  NON_EXISTS: ["Not submitted", "warn"],
  NONE: ["Not submitted", "warn"],
};
const QUALITY: Record<string, [string, Tone]> = {
  GREEN: ["🟢 High", "good"],
  YELLOW: ["🟡 Medium: people may be blocking or reporting", "warn"],
  RED: ["🔴 Low: risk of limits", "bad"],
  UNKNOWN: ["Not rated yet", "info"],
  NA: ["Not rated yet", "info"],
};
const LIMIT: Record<string, string> = {
  TIER_50: "50 people a day",
  TIER_250: "250 people a day",
  TIER_1K: "1,000 people a day",
  TIER_10K: "10,000 people a day",
  TIER_100K: "100,000 people a day",
  TIER_UNLIMITED: "Unlimited",
};

/** Meta's business verification states, in lower case on the API. */
function verification(v: string | undefined): StatusRow {
  const s = (v ?? "").toLowerCase();
  if (!s)
    return {
      label: "Business verification",
      value: "Not shown to this token",
      tone: "info",
      hint: "Check Meta Business Settings → Security Centre.",
    };
  if (s === "verified") return { label: "Business verification", value: "✅ Verified", tone: "good" };
  if (s.includes("pending") || s === "in_review") return { label: "Business verification", value: "In review", tone: "warn" };
  if (s === "rejected" || s === "failed") return { label: "Business verification", value: "Rejected", tone: "bad" };
  return {
    label: "Business verification",
    value: "❌ Not verified",
    tone: "warn",
    hint: "Without it, people see the number instead of the name unless they save it.",
  };
}

export function statusRows(phone: PhoneFields, waba: WabaFields | null): StatusRow[] {
  const rows: StatusRow[] = [];
  if (phone.verified_name || phone.display_phone_number)
    rows.push({ label: "Number", value: [phone.verified_name, phone.display_phone_number].filter(Boolean).join(" · "), tone: "info" });
  if (phone.name_status) {
    const [v, t] = NAME[phone.name_status] ?? [phone.name_status.replace(/_/g, " ").toLowerCase(), "info" as Tone];
    rows.push({ label: "Display name", value: v, tone: t });
  }
  rows.push(verification(waba?.business_verification_status));
  if (typeof phone.is_official_business_account === "boolean")
    rows.push({ label: "Green tick", value: phone.is_official_business_account ? "✅ Yes" : "No", tone: phone.is_official_business_account ? "good" : "info" });
  if (phone.quality_rating) {
    const [v, t] = QUALITY[phone.quality_rating] ?? [phone.quality_rating, "info" as Tone];
    rows.push({ label: "Quality", value: v, tone: t });
  }
  if (phone.messaging_limit_tier)
    rows.push({ label: "Messaging limit", value: LIMIT[phone.messaging_limit_tier] ?? phone.messaging_limit_tier, tone: "info", hint: "New chats you can start per day; replies to people who write first don't count." });
  if (phone.code_verification_status)
    rows.push({
      label: "Number confirmed",
      value: phone.code_verification_status === "VERIFIED" ? "Yes" : phone.code_verification_status.replace(/_/g, " ").toLowerCase(),
      tone: phone.code_verification_status === "VERIFIED" ? "good" : "warn",
    });
  return rows;
}
