import "server-only";
import { getWhatsAppSendConfig } from "./env";
import { statusRows, type PhoneFields, type StatusRow, type WabaFields } from "./statusRows";

// Asks Meta, with the server's own token, how the WhatsApp number stands.
// Asks for every field at once, then falls back to a smaller set if Meta
// refuses one (field availability depends on the token's permissions).

const PHONE_FIELDS = [
  "display_phone_number,verified_name,name_status,code_verification_status,quality_rating,messaging_limit_tier,is_official_business_account",
  "display_phone_number,verified_name,name_status,quality_rating",
];

async function get<T>(path: string, fields: string, token: string, version: string): Promise<T | { error: string }> {
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${path}?fields=${fields}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const body = (await res.json()) as T & { error?: { message?: string } };
    if (!res.ok || body.error) return { error: body.error?.message ?? `HTTP ${res.status}` };
    return body;
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function getWhatsAppStatus(): Promise<{ rows: StatusRow[] } | { error: string }> {
  let cfg;
  try {
    cfg = getWhatsAppSendConfig();
  } catch {
    return { error: "WhatsApp is not connected (token, phone number ID or API version missing)." };
  }
  let phone: PhoneFields | { error: string } = { error: "no answer" };
  for (const f of PHONE_FIELDS) {
    phone = await get<PhoneFields>(cfg.phoneNumberId, f, cfg.accessToken, cfg.apiVersion);
    if (!("error" in phone)) break;
  }
  if ("error" in phone) return { error: `Meta didn't answer: ${phone.error}` };

  const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();
  let waba: WabaFields | null = null;
  if (wabaId) {
    const w = await get<WabaFields>(wabaId, "name,business_verification_status", cfg.accessToken, cfg.apiVersion);
    waba = "error" in w ? null : w;
  }
  return { rows: statusRows(phone, waba) };
}
