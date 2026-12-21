// What an AI service said when it refused a request, safe to log: the HTTP
// status plus the provider's own error code, type and message (OpenAI-style
// `{ error: { code, type, message } }`, which Gemini, Groq and compatible
// services use). Key-like strings are removed and the message is shortened, so a log
// line never carries a credential. Never throws.

export type AiErrorDetail = { status: number; code?: string; type?: string; message?: string };

const KEY_LIKE = /\b(gsk|sk|pk|rk|xai|key)[-_][A-Za-z0-9_-]{8,}\b|\bAIza[A-Za-z0-9_-]{20,}|\bBearer\s+\S+/gi;

function clean(value: unknown, max: number): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const text = String(value).replace(KEY_LIKE, "[redacted]").replace(/[\u0000-\u001f]+/g, " ").trim();
  return text ? text.slice(0, max) : undefined;
}

export async function aiErrorDetail(response: { status: number; text: () => Promise<string> }): Promise<AiErrorDetail> {
  const detail: AiErrorDetail = { status: response.status };
  let raw = "";
  try {
    raw = await response.text();
  } catch {
    return detail;
  }
  try {
    // Google sometimes wraps the error in a one-item array.
    const parsed = JSON.parse(raw) as unknown;
    const body = (Array.isArray(parsed) ? parsed[0] : parsed) as { error?: unknown; message?: unknown; code?: unknown };
    const error = (body && typeof body.error === "object" && body.error !== null ? body.error : body) as Record<string, unknown>;
    detail.code = clean(error.code, 60);
    detail.type = clean(error.type, 60);
    detail.message = clean(error.message ?? (typeof body.error === "string" ? body.error : undefined), 240);
  } catch {
    detail.message = clean(raw, 240);
  }
  return detail;
}
