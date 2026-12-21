import "server-only";

import { getWhatsAppAiConfigs, WhatsAppConfigError, type AiConfig, type WhatsAppAiProviderName } from "@/lib/whatsapp/env";
import { aiErrorDetail } from "@/lib/whatsapp/ai/errorDetail";
import { logWarn } from "@/lib/logger";

// One place that sends a chat request to the AI. It tries each service that
// is set up, in order (Gemini, then the older Groq setup), and moves on when
// one refuses (bad key, busy, over its free limit) or doesn't answer. Callers
// get the reply body, or a plain "unconfigured"/"failed" to fall back on.

export type ChatPayload = {
  temperature: number;
  max_tokens: number;
  response_format?: { type: "json_object" };
  messages: { role: "system" | "user" | "assistant"; content: string }[];
};

export type ChatResult =
  | { status: "ok"; body: unknown; provider: WhatsAppAiProviderName }
  | { status: "unconfigured" }
  | { status: "failed" };

// The longest one turn waits across every service, so a slow first service
// still leaves the customer a quick answer from the menu.
const TOTAL_BUDGET_MS = 9_000;
const MIN_ATTEMPT_MS = 1_500;

// Gemini 3 models think before answering by default; for short chat replies
// that only adds delay and can use up the reply's token allowance, so ask for
// the least thinking. GEMINI_REASONING_EFFORT can change it ("none" sends nothing).
function providerExtras(config: AiConfig): Record<string, unknown> {
  if (config.provider !== "gemini") return {};
  const effort = process.env.GEMINI_REASONING_EFFORT?.trim().toLowerCase() || "minimal";
  return effort === "none" ? {} : { reasoning_effort: effort };
}

function loadConfigs(label: string): AiConfig[] | null {
  try {
    return getWhatsAppAiConfigs();
  } catch (error) {
    logWarn(`${label} misconfigured`, { reason: error instanceof WhatsAppConfigError ? "incomplete_config" : "unknown" });
    return null;
  }
}

export async function postChatCompletion(label: string, payload: ChatPayload, attemptTimeoutMs: number): Promise<ChatResult> {
  const configs = loadConfigs(label);
  if (configs === null) return { status: "failed" };
  if (configs.length === 0) return { status: "unconfigured" };

  const started = Date.now();
  for (const config of configs) {
    const remaining = TOTAL_BUDGET_MS - (Date.now() - started);
    if (remaining < MIN_ATTEMPT_MS) break;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.min(attemptTimeoutMs, remaining));
    try {
      const response = await fetch(config.endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: config.model, ...providerExtras(config), ...payload }),
      });
      if (response.ok) return { status: "ok", body: await response.json(), provider: config.provider };
      // 401 bad key, 404 unknown model, 429 busy or over the limit: try the next one.
      logWarn(`${label} request rejected`, { provider: config.provider, ...(await aiErrorDetail(response)) });
    } catch (error) {
      logWarn(`${label} request failed`, {
        provider: config.provider,
        reason: error instanceof Error && error.name === "AbortError" ? "timeout" : "network_error",
      });
    } finally {
      clearTimeout(timeout);
    }
  }
  return { status: "failed" };
}

export type AiServiceCheck = { provider: WhatsAppAiProviderName; model: string; ok: boolean; status: number | "timeout" | "network_error"; ms: number; code?: string; message?: string };

// Asks each AI service for a tiny JSON reply, the same mode the assistant
// uses, and reports whether it answered. No customer data is sent, and no
// key or reply text comes back.
export async function checkAiServices(): Promise<{ configured: boolean; services: AiServiceCheck[] }> {
  const configs = loadConfigs("AI health check");
  if (!configs || configs.length === 0) return { configured: false, services: [] };
  const services = await Promise.all(configs.map(async (config): Promise<AiServiceCheck> => {
    const started = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    const base = { provider: config.provider, model: config.model };
    try {
      const response = await fetch(config.endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: config.model,
          ...providerExtras(config),
          temperature: 0,
          // The same allowance the assistant's JSON replies get.
          max_tokens: 200,
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: 'Reply with exactly this JSON and nothing else: {"ok":true}' }],
        }),
      });
      const ms = Date.now() - started;
      if (!response.ok) {
        const detail = await aiErrorDetail(response);
        return { ...base, ok: false, status: response.status, ms, code: detail.code, message: detail.message };
      }
      const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = body?.choices?.[0]?.message?.content ?? "";
      let ok = false;
      try { ok = (JSON.parse(content.replace(/^```(?:json)?|```$/g, "").trim()) as { ok?: unknown }).ok === true; } catch { ok = false; }
      return { ...base, ok, status: response.status, ms, ...(ok ? {} : { message: "answered, but not with the JSON asked for" }) };
    } catch (error) {
      return { ...base, ok: false, status: error instanceof Error && error.name === "AbortError" ? "timeout" : "network_error", ms: Date.now() - started };
    } finally {
      clearTimeout(timeout);
    }
  }));
  return { configured: true, services };
}
