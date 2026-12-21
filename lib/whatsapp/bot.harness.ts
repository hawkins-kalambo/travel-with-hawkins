// Shared by bot.answers.test.ts: runs one customer message through the real
// WhatsApp processor (real intent sorting, small talk, urgency, approved
// knowledge, messages) with the database, WhatsApp API and AI replaced, and
// reports what the customer would see. Call setupBotHarness() once at the top
// of a test file, before anything imports the processor.
import { mock } from "node:test";

export type BotReply = { texts: string[]; step: string | null; handoff: boolean; list: boolean };

const delivered: Array<{ type: string; text?: string; body?: string }> = [];
let lastStep: string | null = null;
let handoff = false;
let conversationRow: Record<string, unknown> = {};
let claim: unknown = null;

export async function setupBotHarness() {
  mock.module("@/lib/logger", { exports: { logInfo() {}, logWarn() {}, logError() {} } });
  mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
  mock.module("@/lib/whatsapp/client", { exports: { markWhatsAppMessageRead: async () => {} } });
  mock.module("@/lib/whatsapp/ai-provider", { exports: { getWhatsAppAiProvider: () => null } });
  mock.module("@/lib/serviceRequestsServer", { exports: { createWhatsAppServiceRequest: async () => ({ id: "sr-1", reference: "RQ-1234" }), appendRequestDetails: async () => {} } });
  mock.module("@/lib/whatsapp/ai/audit", { exports: { recordAiInteraction: async () => null, setInteractionFeedback: async () => {} } });
  // No admin-managed answers in this test: the bot's own approved answers are what's measured.
  const empty = { select: () => empty, eq: () => empty, order: () => empty, limit: async () => ({ data: [], error: null }) };
  mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: () => empty, rpc: async () => ({ data: null, error: { message: "not in test" } }) } } });
  const none = async () => [];
  mock.module("@/lib/whatsapp/domain", {
    exports: {
      findAvailableDepartures: none, findDepartureForRouteDate: async () => null, listDeparturesForRouteDate: none,
      describeDeparture: () => "", loadDeparture: async () => null, createWhatsAppBooking: async () => ({ outcome: "rejected", reason: "test" }),
      createUnassignedWhatsAppBooking: async () => ({ outcome: "rejected", reason: "test" }), listBookableRoutes: none,
      loadBookableRoute: async () => null, listPopularRoutes: none, findGeneralRoute: async () => null, findStudentRoute: async () => null,
      listActiveUniversities: none, matchActiveUniversity: () => null, createRouteRequest: async () => ({ id: "rr" }),
      getBookingFeeAmount: async () => 5000, getOrCreateBookingFeeCheckout: async () => ({ outcome: "rejected", reason: "test" }),
      listWhatsAppBookings: none, loadWhatsAppBooking: async () => null, cancelWhatsAppBooking: async () => ({ outcome: "not_found" }),
      trackBookingForWhatsApp: async () => null,
    },
  });
  mock.module("@/lib/whatsapp/repository", {
    exports: {
      claimWebhookEvent: async () => claim, finishWebhookEvent: async () => {}, failWebhookEvent: async () => {},
      updateDeliveryStatus: async () => {}, ensureConversation: async () => ({ ...conversationRow }), recordInbound: async () => {},
      deliverAndRecord: async (_c: unknown, message: { type: string; text?: string; body?: string }) => { delivered.push(message); return "wamid.out"; },
      transitionState: async (c: Record<string, unknown>, step: string, data: unknown) => { lastStep = step; return { ...c, step, data, version: Number(c.version) + 1 }; },
      setLanguage: async (c: Record<string, unknown>, language: string) => ({ ...c, language }),
      setOptOut: async () => {},
      requestHuman: async (c: Record<string, unknown>) => { handoff = true; return { ...c, status: "waiting" }; },
      cancelHumanRequest: async (c: Record<string, unknown>) => ({ ...c, status: "bot_controlled" }),
    },
  });
  const { processWhatsAppEvent } = await import("./processor.ts");

  return async function ask(text: string, opts: { step?: string; language?: "en" | "ny" } = {}): Promise<BotReply> {
    delivered.length = 0; lastStep = null; handoff = false;
    conversationRow = {
      conversationId: "conv-1", contactId: "contact-1", waId: "+265991234567", language: opts.language ?? "en",
      mode: "bot", status: "bot_controlled", step: opts.step ?? "menu", data: {}, version: 1,
      serviceWindowExpiresAt: null, stateExpiresAt: null, optedOut: false,
    };
    claim = { eventId: "evt", correlationId: "corr", event: { kind: "message", id: `wamid.${Math.random().toString(36).slice(2)}`, from: "+265991234567", inputType: "text", text } };
    await processWhatsAppEvent("evt");
    return {
      texts: delivered.map((m) => m.text ?? m.body ?? `[${m.type}]`),
      step: lastStep, handoff, list: delivered.some((m) => m.type === "list" || m.type === "buttons"),
    };
  };
}
