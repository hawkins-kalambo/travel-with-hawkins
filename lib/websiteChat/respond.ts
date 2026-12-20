import "server-only";

import { answerFromApprovedKnowledge, WEBSITE_CHAT_FACTS } from "@/lib/websiteChat/knowledge";
import { wantsHuman } from "@/lib/websiteChat/intent";
import { recordBotMessage, requestHuman } from "@/lib/websiteChat/repository";
import { notifyAdminOfHandoff } from "@/lib/websiteChat/adminAlerts";
import { getWhatsAppAiProvider } from "@/lib/whatsapp/ai-provider";
import { logError } from "@/lib/logger";
import type { WebsiteChatConversationState, WebsiteChatMessage } from "@/lib/websiteChat/types";

export const WELCOME_MESSAGE =
  "Hi! I'm the Travel with Hawkins assistant. Ask me about bus tickets, car hire, airport pickups, tours, payments or your booking — or type \"agent\" anytime to reach a team member.";

// The website chat's own facts for the AI (the WhatsApp bot keeps its list).
const WEBSITE_AI_CHANNEL = {
  assistant: "the Travel With Hawkins website chat (bus tickets, car hire, airport pickups and tours across Malawi)",
  facts: WEBSITE_CHAT_FACTS,
};

const HANDOFF_MESSAGE = "Connecting you with a team member now — they'll reply here as soon as they're available.";
const UNSAFE_MESSAGE = "I can't help with that. Type \"agent\" if you'd like to talk to a team member.";
// "unknown" = clearly travel-related, but past what I can answer on my own.
// "unrelated" = not about Travel with Hawkins at all — redirect rather than
// pretend to look something up.
const UNKNOWN_MESSAGE = "I'm not sure about that one. Type \"agent\" and a team member will help — or ask me about bus tickets, car hire, airport pickups, tours, payments or your booking.";
const UNRELATED_MESSAGE = "I can only help with Travel with Hawkins bookings and travel questions. Type \"agent\" if you'd like to talk to a team member about something else.";
const BOOKING_HINT = "Search your trip on the Bus tickets page (travelwithhawkins.com/trips): choose From, To, date and passengers, pick a bus, add your details and pay the booking fee to hold your seat.";
const ACCOUNT_HINT = "Open Find my booking (travelwithhawkins.com/payment) with your booking ID and the phone number or email you booked with. I can't look up live booking or payment details from here — type \"agent\" if you need a person.";

// Given a guest's message, decide the bot's reaction: answer from the FAQ
// layer, hand off to a human, or go silent (once a human already has
// control — mirrors lib/whatsapp/processor.ts's `if (mode === "human") return`).
export async function respondToGuestMessage(
  conversation: WebsiteChatConversationState,
  text: string
): Promise<{ conversation: WebsiteChatConversationState; botMessage: WebsiteChatMessage | null }> {
  if (conversation.mode === "human") {
    return { conversation, botMessage: null };
  }

  if (wantsHuman(text)) {
    const next = await requestHuman(conversation);
    const botMessage = await recordBotMessage(conversation.conversationId, HANDOFF_MESSAGE);
    // Awaited (not fire-and-forget) so it actually completes before this
    // serverless function's response ends -- same convention as the booking
    // route's admin notifications. A failure here must never block the
    // handoff the customer already saw confirmed above.
    await notifyAdminOfHandoff(conversation.conversationId, conversation.contactId, conversation.name).catch((error) => {
      logError("notifyAdminOfHandoff failed", { error: error instanceof Error ? error.message : String(error) });
    });
    return { conversation: next, botMessage };
  }

  const answer = answerFromApprovedKnowledge(text);
  if (answer.outcome === "answered") {
    const botMessage = await recordBotMessage(conversation.conversationId, answer.text);
    return { conversation, botMessage };
  }
  // "unsafe" (prompt injection) is a hard stop — never forwarded to the model.
  if (answer.outcome === "unsafe") {
    const botMessage = await recordBotMessage(conversation.conversationId, UNSAFE_MESSAGE);
    return { conversation, botMessage };
  }

  // "unknown" / "unrelated": the deterministic layer couldn't place it. Ask the
  // SAME server-side provider the WhatsApp bot uses (reused, not a parallel
  // client; disabled -> null). It only proposes an intent or replies strictly
  // from the approved facts — it never looks up a fare, seat, schedule,
  // booking or payment. Only the guest's message text is sent.
  const provider = getWhatsAppAiProvider();
  let reply = answer.outcome === "unrelated" ? UNRELATED_MESSAGE : UNKNOWN_MESSAGE;
  if (provider) {
    try {
      const ai = await provider.interpret(text, "en", WEBSITE_AI_CHANNEL);
      if (ai.answer) reply = ai.answer;
      else if (ai.intent === "agent") {
        const next = await requestHuman(conversation);
        const botMessage = await recordBotMessage(conversation.conversationId, HANDOFF_MESSAGE);
        await notifyAdminOfHandoff(conversation.conversationId, conversation.contactId, conversation.name)
          .catch((error) => logError("notifyAdminOfHandoff failed", { error: error instanceof Error ? error.message : String(error) }));
        return { conversation: next, botMessage };
      }
      else if (ai.intent === "routes" || ai.intent === "booking") reply = BOOKING_HINT;
      else if (ai.intent === "tracking" || ai.intent === "payment") reply = ACCOUNT_HINT;
      // clarify / question / menu / unknown -> keep the safe fallback above.
    } catch (error) {
      logError("website chat AI interpret failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }
  const botMessage = await recordBotMessage(conversation.conversationId, reply);
  return { conversation, botMessage };
}
