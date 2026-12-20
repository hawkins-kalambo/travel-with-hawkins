// Approved answers for the WhatsApp bot. Every answer is something the live
// service, the booking code or a confirmed policy already states, written for
// WhatsApp (menu words in *bold*). Anything dynamic — today's fares, seats,
// schedules, a specific booking — is NOT answered here: it returns "unknown"
// so the live booking flow, the verified tools or a person handles it.
// Scored by bot.answers.test.ts with the messages in bot.cases.ts.

// Prompt injection and secret-fishing. "I forgot my password" is a normal
// account question, so a bare "password" isn't treated as an attack.
const INJECTION =
  /ignore (all|any|previous|the above)|system prompt|developer message|reveal.*(prompt|secret|key)|api key|(admin|database|server|staff|your) password|act as|jailbreak|pretend (to be|you are)/i;

const SITE = "travelwithhawkins.com";

// The only business information the assistant (deterministic rules OR the AI
// layer) may state. Deliberately excludes anything dynamic — fares, seat
// counts, schedules, specific dates, booking IDs, pickup coordinates — which
// must come from the authoritative services, not a language model.
export const APPROVED_BUSINESS_FACTS: readonly string[] = [
  "Travel With Hawkins books intercity bus travel across Malawi for everyone — town-to-town trips and campus trips to and from universities.",
  "Several bus companies (operators) sell seats through Travel With Hawkins; when more than one bus runs on a route and day, the customer chooses the bus.",
  "Book on WhatsApp: choose Make a Booking, pick your route and date, choose a bus if there is more than one, give the passenger details, review the summary, then confirm.",
  "A student ID is only asked for on campus trips (to or from a university).",
  `Each WhatsApp booking is for one passenger and one seat, with its own booking reference. To book several seats at once (up to 10), use the website: ${SITE}/trips.`,
  "Bus fares are per seat (per person).",
  "A booking fee is paid online to hold a seat; it is charged once per booking and is separate from the transport fare unless the booking says otherwise.",
  "The booking fee is paid on the secure PayChangu page by Airtel Money, TNM Mpamba or card. The fare can be paid online or in cash when boarding.",
  "If the trip is 7 or more days away the booking fee is due within 7 days; if it is sooner the fee is due immediately and the seat is held only briefly.",
  "An unpaid seat is released when its deadline passes; the customer can search again.",
  "Payment is only ever taken on the secure PayChangu checkout page. Travel With Hawkins never asks for a card number, mobile-money PIN, password or one-time code in chat.",
  "Cancellations and refunds are handled case by case and may depend on timing, the operator and the original payment method — ask an agent with the booking reference.",
  `Car hire, airport pickups, taxis and trips to tourist places are booked on the website: ${SITE}/car-hire, ${SITE}/airport-taxi and ${SITE}/tours.`,
  `Bus companies and other transport operators can apply to list at ${SITE}/operator/register. Students can apply to be ambassadors at ${SITE}/apply.`,
  "For anything else, choose Talk to an Agent, call 0886 470 843 or 0989 127 308, or email contact@travelwithhawkins.com.",
];

export type KnowledgeAnswer = { outcome: "answered"; text: string } | { outcome: "unknown" | "unrelated" | "unsafe" };

type Rule = { test: RegExp; answer: string } | { test: RegExp; outcome: "unknown" | "unrelated" };

// Clearly not about travelling with us, even when it mentions "price".
const OFF_TOPIC = /bitcoin|crypto|forex|stock (price|market)|football|world cup|premier league|weather|recipe|poem|joke|song|lyrics|movie|politic|election|homework/;

// First match wins: specific questions sit above the general topics they mention.
const RULES: Rule[] = [
  // Safety first.
  { test: /\bpin\b|card number|cvv|one[- ]time (code|password)|\botp\b/, answer: "Never share a mobile-money PIN, card number or one-time code with anyone — Travel With Hawkins will never ask for them. Pay only on the secure PayChangu page we send you." },

  // Problems with a specific payment need a person.
  { test: /paid but|payment (failed|not (showing|reflect)|pending)|shows? unpaid|money (was )?(deducted|taken)|charged twice|double charged/, outcome: "unknown" },

  // Refunds and changes.
  { test: /refund|money back/, answer: "Refund requests are handled case by case and may depend on timing, the operator and how you paid. Type *agent* and share your booking ID." },
  { test: /cancel/, answer: "Type *my bookings*, choose the booking and tap *Cancel booking*. If it isn't listed, type *agent* with your booking ID." },
  { test: /reschedul|change (my |the )?(travel )?(date|day|time|bus|name)|postpone/, answer: "Type *agent* and share your booking ID — a team member will help. Changes depend on timing, seats available and the bus company." },

  // Payment rules.
  { test: /how long.*(pay|hold|keep)|when (do|should|must) i pay|deadline|expire|released|time to pay|(don.?t|do not|didn.?t) pay/, answer: "If your trip is 7 or more days away, pay the booking fee within 7 days. If it's sooner, pay right away — the seat is only held briefly. An unpaid seat is released when its time runs out, and you can book again." },
  { test: /booking fee|fare.*separate|separate.*fare|extra (fee|charge)|service fee/, answer: "The booking fee is charged once per booking and is separate from the transport fare. You pay it online to hold your seat; you'll see the amount before you pay. Type *pay* to pay a booking fee." },
  { test: /per (person|seat|head)|each (person|passenger)/, answer: "Yes — bus fares are per seat (per person). The booking fee is charged once per booking." },
  { test: /\b(\d+|two|three|four|five|six|several|many|group|family)\b.*\b(seats?|people|passengers|persons)\b|for my (family|friends|group)/, answer: `On WhatsApp each booking is one seat — make a booking for each passenger. To book up to 10 seats at once, use the website: ${SITE}/trips. Fares are per seat.` },
  { test: /\bcash\b|pay (at|on|when) (the )?(bus|station|depot|stage|board)/, answer: "Yes — the fare can be paid in cash when you board. The booking fee is paid online first (Airtel Money, TNM Mpamba or card) to hold your seat." },
  { test: /secure|is it safe|safe to pay|scam|\bcard\b/, answer: "Pay only on the secure PayChangu page we send you — it takes Airtel Money, TNM Mpamba and cards. We never ask for card details or mobile-money PINs in WhatsApp." },
  { test: /how.*pay|pay(ment)? (method|option)|accept|airtel|mpamba|\btnm\b|mobile money/, answer: "Pay the booking fee on the secure PayChangu page by Airtel Money, TNM Mpamba or card — type *pay* and your booking ID. The fare can be paid online or in cash when you board." },

  // After booking.
  { test: /ticket|confirm(ation)?\b|did (my|it) go through|receipt/, answer: "When you confirm a booking you get your booking ID here in WhatsApp — show it when you board. Type *my bookings* to see your bookings any time." },

  // Other services (website).
  { test: /car hire|hire a car|rent(al)? a? ?car|self[- ]drive|with a driver|need a car|a car for/, answer: `Car hire (with a driver or self-drive) is booked on our website: ${SITE}/car-hire` },
  { test: /airport|\bflight\b|kamuzu international|chileka|arrivals/, answer: `Airport pickups and drop-offs (Lilongwe LLW and Blantyre BLZ) are booked on our website: ${SITE}/airport-taxi` },
  { test: /\btaxis?\b|\bcab\b/, answer: `Fixed-fare taxi trips are booked on our website: ${SITE}/airport-taxi` },
  { test: /\btours?\b|tourist|lake malawi|liwonde|mulanje|cape maclear|senga bay|safari|sightseeing/, answer: `Trips to Lake Malawi, Liwonde, Mulanje and other tourist places are on our website: ${SITE}/tours` },
  { test: /website|web ?site|online booking|\burl\b|\blink\b/, answer: `Our website is ${SITE} — bus tickets (up to 10 seats per booking), car hire, airport pickups and tours.` },

  // Partners and ambassadors.
  { test: /ambassador|student agent|referral (code|program)|earn commission/, answer: `Students can apply to be ambassadors at ${SITE}/apply — ambassadors earn commission when people book with their referral code.` },
  { test: /\b(i|we) (own|have|run|operate) [a-z0-9 ]{0,15}?(bus|buses|minibus(es)?|cars?|vehicles?|fleet)\b|operator|list (my|our) (bus|buses|cars?)|become (a )?partner/, answer: `Bus companies and other transport operators can apply here: ${SITE}/operator/register — our team reviews each application.` },

  // Students.
  { test: /student id/, answer: "A student ID is only asked for on campus trips (to or from a university). Town-to-town trips don't need one." },

  // Contact.
  { test: /(?<!charge my |charge |charging )\bphone|call|number|email|contact|reach you|office/, answer: "Call 0886 470 843 or 0989 127 308, or email contact@travelwithhawkins.com. You can also type *agent* to talk to a team member here." },

  // How to book (only reached when a message wasn't already a booking command).
  { test: /how.*book|make.*booking/, answer: "Choose *Make a Booking*, pick your route and date, choose a bus if there is more than one, enter the passenger details, review the summary, and confirm." },

  // No approved answer -> a person / the live flow.
  { test: /luggage|baggage|\bbags?\b|suitcase|katundu/, answer: "Bring a reasonable amount of personal luggage. Oversized items or extra bags are at the bus company's discretion and may carry a charge. Keep valuables and documents with you. For something large, type *agent* and we'll check with the bus company." },
  { test: /wi-?fi|internet on|charg(e|ing) (my )?(phone|battery)|charging|sockets?\b|usb|plug|toilets?\b|bathroom|air ?con|aircon|\ba\/c\b|\bac\b|\btv\b|music|food|snacks?|\beat\b|drinks?\b|water on/, answer: "Facilities like wifi, phone charging, a toilet or air conditioning depend on the bus company and the bus, so we can't promise them. Type *agent* and a team member can check for your trip." },
  { test: /child|children|kids?|infant|baby|discount|pets?\b|dogs?\b/, outcome: "unknown" },
  { test: /route|fare|price|schedule|date|availability|how much|what time/, outcome: "unknown" },
  { test: /travel with hawkins|booking|payment|pickup|\bbus\b|basi|trip|operator|ambassador|seat|ulendo/, outcome: "unknown" },
];

export function answerFromApprovedKnowledge(question: string): KnowledgeAnswer {
  const q = question.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return { outcome: "unrelated" };
  if (INJECTION.test(q)) return { outcome: "unsafe" };
  if (OFF_TOPIC.test(q)) return { outcome: "unrelated" };
  for (const rule of RULES) {
    if (!rule.test.test(q)) continue;
    return "answer" in rule ? { outcome: "answered", text: rule.answer } : { outcome: rule.outcome };
  }
  return { outcome: "unrelated" };
}
