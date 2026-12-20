import type { WhatsAppActionId, WhatsAppLanguage } from "@/lib/whatsapp/types";

export type DeterministicIntent =
  | "menu" | "back" | "cancel" | "restart" | "agent" | "opt_out" | "opt_in"
  | "routes" | "booking" | "payment" | "tracking" | "mybookings" | "question" | "language" | "unknown";

const ACTION_INTENTS: Partial<Record<WhatsAppActionId, DeterministicIntent>> = {
  menu_routes: "routes", menu_booking: "booking", menu_payment: "payment",
  menu_tracking: "tracking", menu_mybookings: "mybookings", menu_question: "question",
  menu_agent: "agent", menu_language: "language", flow_cancel: "cancel", flow_back: "back",
};

// Messages about how things work, not a request to start a flow. Matched
// after explicit commands (agent, tracking, paying a booking) and before the
// broad "book"/"pay"/"how much" keywords.
const INFORMATIONAL = new RegExp([
  "\\bcash\\b", "pay (at|on|when) (the )?(bus|station|depot|stage|board)", "need a car|a car for", "airtel", "mpamba", "mobile money", "\\bcard\\b", "safe to pay", "is it safe", "secure",
  "how (do|can|should) (i|we) pay", "payment (method|option)s?", "(how much|what) is the booking fee", "booking fee",
  "how long", "deadline", "expire", "per (person|seat|head)", "for \\d+ (people|persons|passengers|seats)",
  "(\\d+|two|three|four|five) (people|persons|passengers|seats)", "child|children|kids|infant|baby",
  "refund", "\\bcancel(l?ing|l?ed)? (my|a|the) booking", "change (my|the) (travel )?(date|day|time|bus|name)", "reschedul",
  "student id", "luggage|baggage|\\bbags?\\b|katundu", "car hire|hire a car|rent a car|self[- ]drive",
  "\\btaxis?\\b", "airport|\\bflight\\b", "\\btours?\\b|tourist|lake malawi|liwonde|mulanje|cape maclear",
  "website", "ambassador", "(i|we) (own|have|run) [a-z0-9 ]{0,12}(bus|buses|minibus|cars?|vehicles?)", "operator",
  "phone number|your number|email|contact|call you", "ticket", "\\bpickup point|where (do|can) (i|we) board",
].join("|"));

export function detectIntent(rawText: string, actionId?: string): DeterministicIntent {
  if (actionId && ACTION_INTENTS[actionId as WhatsAppActionId]) return ACTION_INTENTS[actionId as WhatsAppActionId]!;
  const value = rawText.toLowerCase().trim().replace(/[.!?]+$/g, "");
  if (["stop", "unsubscribe", "opt out", "lekani", "siyani"].includes(value)) return "opt_out";
  if (["start", "subscribe", "opt in", "yambani"].includes(value)) return "opt_in";
  // Standalone greetings and "menu" always return to the main menu. Matched
  // on the whole trimmed message so "hello, I need help" still flows to a
  // real intent.
  if (["menu", "main menu", "0", "hi", "hie", "hey", "hello", "helo", "moni", "bwanji"].includes(value)) return "menu";
  if (["back", "b", "mbuyo"].includes(value)) return "back";
  if (["cancel", "exit", "letsani"].includes(value)) return "cancel";
  if (["restart", "reset", "start over", "yambiraninso"].includes(value)) return "restart";
  // A clear request for a person. A bare "someone" is not enough ("can
  // someone pick me up from the airport?" is a question about pickups).
  if (/\bagents?\b|\bhuman\b|real person|(talk|speak|chat) (to|with) (a |an |the )?(person|someone|somebody|human|agent|team|staff)|customer (care|service|support)|munthu weniweni|wothandiza|lankhulani ndi/.test(value)) return "agent";
  if (/track|status.*booking|booking.*status|tsatir|onani.*booking/.test(value)) return "tracking";
  // Paying for a booking (a command), checked before "my bookings" so "pay my
  // booking fee" isn't read as "my booking".
  if (/^(pay|payment|payments|pay now|make (a )?payment|lipira|lipirani|pay (a |the |my )?booking fees?|lipirani booking fee)$|\b(want|need|like|wish|ready|let me|help me) to pay\b|\bpay (for )?(my|the|this) (booking|fee|booking fee|fare|seat|trip|ticket)\b|lipira booking/.test(value)) return "payment";
  // Questions about rules and services are answered, even when they mention
  // paying or booking ("can I pay cash?", "can I book for 3 people?").
  if (INFORMATIONAL.test(value)) return "question";
  if (/\bmy bookings?\b(?!\s*fee)|\bmybookings?\b|ma ?booking anga|mabuku anga/.test(value)) return "mybookings";
  if (/\bbook|booking|reserve|pangani booking|kupanga booking|kubuka/.test(value)) return "booking";
  if (/route|fare|how much|travel from|travel to|ulendo|ndikufuna kupita|mtengo/.test(value)) return "routes";
  if (/language|english|chichewa|chilankhulo/.test(value)) return "language";
  if (value.length > 3) return "question";
  return "unknown";
}

export function languageFromInput(rawText: string, actionId?: string): WhatsAppLanguage | undefined {
  if (actionId === "lang_en") return "en";
  if (actionId === "lang_ny") return "ny";
  const value = rawText.trim().toLowerCase();
  if (["english", "en", "1"].includes(value)) return "en";
  if (["chichewa", "ny", "2"].includes(value)) return "ny";
  return undefined;
}
