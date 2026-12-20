// Deterministic FAQ layer for the website chat widget, checked before any AI.
// Every answer here is a fact the live site, the booking code or a confirmed
// policy already states (sources noted per topic), so the bot never invents
// a rule. Questions with no approved answer return "unknown" (offer a
// person); off-topic ones return "unrelated". The scored question set in
// knowledge.cases.ts keeps these answers honest — update both together.

// Prompt-injection and secret-fishing. "Forgot my password" is a normal
// account question, so a bare "password" isn't treated as an attack.
const INJECTION =
  /ignore (all|any|previous|the above)|system prompt|developer message|reveal.*(prompt|secret|key)|api key|(admin|database|server|staff|your) password|act as|jailbreak|pretend (to be|you are)/i;

export type KnowledgeAnswer = { outcome: "answered"; text: string } | { outcome: "unknown" | "unrelated" | "unsafe" };

const SITE = "travelwithhawkins.com";

/**
 * Plain facts the AI fallback may use for questions the patterns below don't
 * cover. Website-specific (the WhatsApp bot has its own list).
 */
export const WEBSITE_CHAT_FACTS: readonly string[] = [
  "Travel With Hawkins books bus tickets across Malawi (town to town and to/from university campuses), car hire, airport pickups and taxis, and trips to tourist places.",
  `Book a bus on the Bus tickets page (${SITE}/trips): choose From, To, date and passengers, pick a bus, add the passenger details, then pay the booking fee. No account is needed.`,
  "Bus fares are per seat (per person). One booking can be for 1 to 10 passengers; the fare is the seat price times the passengers.",
  "The booking fee is a fixed amount charged once per booking, separate from the fare. It is paid online to hold the seat.",
  "A website booking is held for 48 hours for the booking fee; an unpaid booking is released after that and the traveller can book again.",
  "The booking fee is paid online by Airtel Money, TNM Mpamba or card on the secure PayChangu page. The fare can then be paid online, or in cash when boarding.",
  "After booking, the traveller sees a booking ID and gets the details by SMS (and email if given).",
  `Find my booking (${SITE}/payment) shows a booking with the booking ID and the phone number or email used; account holders can also see bookings in their account.`,
  "Each bus in the results shows its departure time, bus company, seats left and pickup point. Some routes have no listed times yet; then the bus company confirms the time by SMS.",
  "If no bus is listed for a route, the results page lets the traveller leave a phone number (Text me when a bus is listed) or send a booking request.",
  "A student ID is only asked for on campus trips (to or from a university).",
  `Car hire (${SITE}/car-hire): cars by the day from partners, with a driver or self-drive.`,
  `Airport pickups and taxis (${SITE}/airport-taxi): Kamuzu International (LLW) and Chileka (BLZ), prices for the whole vehicle, and fixed-fare city taxis.`,
  `Tours (${SITE}/tours): private trips to places like Lake Malawi, Liwonde and Mulanje; visitors can pay by card, with kwacha prices and a dollar estimate.`,
  "Cancellations, date changes and refunds are handled case by case by the team with the booking ID.",
  "Travel With Hawkins never asks for a card number, mobile-money PIN, password or one-time code in chat.",
  `Contact: contact@travelwithhawkins.com, phone 0886 470 843 or 0989 127 308, WhatsApp 0890 845 383.`,
  `Bus companies, car hire firms and tour operators can apply to list at ${SITE}/operator/register. Students can apply to be ambassadors at ${SITE}/apply.`,
];

// Clearly not about travelling with us, even when it says "price" or "how much".
const OFF_TOPIC = /bitcoin|crypto|forex|stock (price|market)|shares? price|football|world cup|premier league|weather|recipe|poem|joke|song|lyrics|movie|politic|election|homework|math(s|ematics)? (question|problem)/;

type Rule = { test: RegExp; answer: string } | { test: RegExp; outcome: "unknown" | "unrelated" };

// Order matters: the first matching rule wins, so specific questions sit
// above the general topics they mention (e.g. "pay cash" before "pay").
const RULES: Rule[] = [
  // --- Safety: never ask for secrets (lib/whatsapp/knowledge.ts policy).
  {
    test: /\bpin\b|card number|cvv|one[- ]time (code|password)|\botp\b|verification code to you/,
    answer: "Never share a mobile-money PIN, card number or one-time code with anyone — Travel With Hawkins will never ask for them. Pay only on the secure PayChangu page that opens from your booking.",
  },

  // --- Problems that need a person with the booking (no self-serve answer).
  { test: /paid but|payment (failed|not (showing|reflect)|pending)|shows? unpaid|money (was )?(deducted|taken)|charged twice|double charged/, outcome: "unknown" },

  // --- Refunds / changes (case by case — approved policy).
  { test: /refund|money back/, answer: "Refunds are handled case by case, depending on timing, the bus company and how you paid. Type \"agent\" and share your booking ID, and a team member will look at it." },
  {
    test: /cancel|reschedul|change (my |the )?(travel )?(date|day|time|bus|seat|name)|postpone|move my (trip|booking)/,
    answer: "Type \"agent\" and share your booking ID — a team member will help. Changes depend on timing and seats available.",
  },

  // --- Booking fee and payment deadline (bookings API, settings, 48h web hold).
  {
    test: /how long.*(pay|hold|keep)|when (do|should|must) i pay|deadline|expire|released|time to pay|(don.?t|do not|didn.?t|not) pay|if i (don.?t|fail to) pay|unpaid booking/,
    answer: "Your seat is held for 48 hours after you book. Pay the booking fee within that time, or the booking is released and you can book again.",
  },
  {
    test: /booking fee|fare.*separate|separate.*fare|extra (fee|charge)|service fee/,
    answer: "The booking fee is a fixed amount charged once per booking, separate from the fare. You pay it online to hold your seat; the fare is paid after that, online or in cash when you board. The amount is shown before you pay.",
  },

  // --- Seats and fares (per seat since Dec 2026; 1–10 passengers).
  { test: /child|children|kids?|infant|baby|student discount|discount/, outcome: "unknown" },
  {
    test: /\b(\d+|two|three|four|five|six|several|many|group|family|friends)\b.*\b(seats?|people|passengers|persons)\b|how many (seats|people|passengers)|per (person|seat|head)|for my (family|friends|group|mum|mom|mother|dad|father|parents|wife|husband|sister|brother|kids)|for (my )?(mum|mom|dad|parents|someone else)|book for (others|someone)/,
    answer: "Fares are per seat. You can book 1 to 10 passengers in one booking — the fare is the seat price times the number of passengers. The booking fee is charged once per booking.",
  },

  // --- Payment methods (checkout, PayChangu, cash fare option).
  {
    test: /\bcash\b|pay (on|at|when) (the )?(bus|board)/,
    answer: "Yes — the fare can be paid in cash when you board. The booking fee is paid online first (Airtel Money, TNM Mpamba or card) to hold your seat.",
  },
  {
    test: /foreign card|visa card|mastercard|dollars?|usd|tourist.*pay|pay.*tourist|international card/,
    answer: `Visitors can pay by card. Airport pickups and tours show prices in kwacha with a dollar estimate — see ${SITE}/airport-taxi and ${SITE}/tours.`,
  },
  {
    test: /secure|is it safe|safe to pay|scam|trust/,
    answer: "Yes — payments go through PayChangu's secure checkout. We never ask for your card number or mobile-money PIN in chat.",
  },
  {
    test: /how.*pay|pay(ment)? (method|option)|can i pay|airtel|mpamba|\btnm\b|mobile money|pay by card|pay with/,
    answer: "Pay the booking fee online by Airtel Money, TNM Mpamba or card on the secure PayChangu page. The fare can then be paid online, or in cash when you board.",
  },

  // --- After booking (booking confirmation SMS, Find my booking page).
  {
    test: /(no|didn.?t|did not|haven.?t|never) (get|got|receive|received)? ?(an? |the |my )?(sms|text|message|email)|sms (not|never) (came|arrived)/,
    answer: `The SMS goes to the phone number on the booking — check it was typed correctly. You can always open your booking on Find my booking (${SITE}/payment) with your booking ID, or type \"agent\" and we'll resend the details.`,
  },
  {
    test: /lost.*(booking|id|ticket)|forgot.*booking|don.?t have.*booking id/,
    answer: `Your booking ID is in the SMS we sent when you booked (and the email, if you gave one). Still stuck? Type "agent" with the name and phone number on the booking.`,
  },
  {
    test: /(will|do|did|when) (i|we) (get|receive)|where is my ticket|ticket (sent|by sms|on (my )?phone)|confirm(ation|ed)?\b|did (my|it|the booking) go through|receipt|proof of (booking|payment)/,
    answer: `After you book you see your booking ID on screen and get the details by SMS (and email if you gave one). Show your booking ID when you board. Check it any time on Find my booking: ${SITE}/payment`,
  },
  {
    test: /check.*booking|my booking|booking status|status of|track|find.*booking|where is my (bus|driver)/,
    answer: `Open Find my booking (${SITE}/payment) and enter your booking ID and the phone number or email you booked with. If you have an account, your bookings are also in your account.`,
  },

  // --- Other services (service pages added Dec 2026).
  {
    test: /car hire|hire a car|rent(al)? a? ?car|self[- ]drive|car rental|with a driver|need a car|a car for \d+|a car for (a|the) (day|week|weekend)/,
    answer: `Yes — hire a car per day, with a driver or self-drive: ${SITE}/car-hire. If nothing listed fits, use the request form there and we'll find one.`,
  },
  {
    test: /airport|kamuzu international|chileka|\bllw\b|\bblz\b|flight|arrivals/,
    answer: `Airport pickups and drop-offs at Kamuzu International (LLW) and Chileka (BLZ): ${SITE}/airport-taxi. Prices are for the whole vehicle.`,
  },
  { test: /\btaxis?\b|\bcab\b|ride (in|around) town/, answer: `Fixed-fare taxi trips are on ${SITE}/airport-taxi — the price is agreed before you ride.` },
  {
    test: /\btours?\b|tourist|lake malawi|liwonde|mulanje|cape maclear|senga bay|zomba plateau|nyika|majete|safari|sightseeing|holiday/,
    answer: `Private trips to Lake Malawi, Liwonde, Mulanje and more: ${SITE}/tours. Tell us where and when on the request form there if you don't see the trip you want.`,
  },

  // --- Partners and ambassadors.
  {
    test: /\b(i|we) (own|have|run|operate) [a-z0-9 ]{0,15}?(bus|buses|cars?|taxis?|minibus(es)?|vehicles?|fleet|transport (company|business))\b|list (my|our) (bus|buses|cars?|vehicles?)|become (a )?partner|operator (register|sign ?up|join)|join as (an )?operator|partner with you/,
    answer: `Bus companies, car hire firms and tour operators can apply here: ${SITE}/operator/register. Our team reviews each application.`,
  },
  { test: /ambassador|student agent|campus (agent|rep)|refer(ral)? (code|program)|earn commission/, answer: `Students can apply to be ambassadors at ${SITE}/apply. Ambassadors earn commission when people book with their referral code.` },

  // --- Accounts.
  { test: /forgot.*password|reset.*password|can.?t (log|sign) ?in|won.?t let me (log|sign) ?in|unable to (log|sign) ?in|(login|log in|sign in) (problem|issue|error|not working)/, answer: "On the Sign in page, tap \"Forgot Password?\" and follow the link we send to your email. Still locked out? Type \"agent\" and we'll help." },
  { test: /need an account|without (an )?account|have to (sign up|register)/, answer: "No account is needed to book — just your name and phone number. An account lets you see all your bookings in one place." },
  { test: /account|sign ?up|register|create.*profile|log ?in|sign ?in/, answer: "Tap Sign in at the top, then \"Create Account\". It's free and takes about a minute." },

  // --- Contact.
  { test: /whatsapp/, answer: "WhatsApp us on 0890 845 383, or type \"agent\" here to talk to a team member now." },
  {
    test: /(?<!charge my |charge |charging )\bphone|call|number|contact|email|reach you|office|talk to (someone|a person|a human)/,
    answer: "Phone 0886 470 843 or 0989 127 308, WhatsApp 0890 845 383, or email contact@travelwithhawkins.com. You can also type \"agent\" to talk to a team member here.",
  },

  // --- No bus / timetable / pickup (results page behaviour).
  {
    test: /no bus|not available|can.?t find (a |my )?(bus|route)|no (results|routes?)|route (is )?not (there|listed)/,
    answer: "If no bus is listed yet, the results page lets you leave your number — tap \"Text me when a bus is listed\" — or send a booking request and we'll look for a bus for you.",
  },
  {
    test: /what time|departure time|leave at|when does .*(leave|depart)|schedule|timetable|bus (at|in the) (night|morning|evening|afternoon)|(night|morning|evening|early) bus/,
    answer: `Search your trip on the Bus tickets page (${SITE}/trips) — each bus shows its departure time and seats left. If a route has no times listed, the bus company confirms the departure time by SMS.`,
  },
  {
    test: /pick ?up|meet(ing)? point|where.*(board|get on)|bus (stage|station|depot)/,
    answer: "The pickup point is shown on each bus in the search results and on your booking. Type \"agent\" if you need directions.",
  },

  // --- Campus trips.
  { test: /student id/, answer: "A student ID is only asked for on campus trips (to or from a university). Town-to-town trips don't need one." },
  {
    test: /universit|campus|college|mzuni|unima|luanar|must\b|students?/,
    answer: `Yes — we run campus trips to and from universities as well as town-to-town buses. Search with the campus as From or To on the Bus tickets page: ${SITE}/trips`,
  },

  // --- How to book, prices and routes (general; after the specifics above).
  {
    test: /how.*(book|buy|get|reserve) (a )?(bus|ticket|seat|trip)?|make a (booking|reservation)|(book|reserve) a (trip|seat|bus|ticket)|buy (a )?ticket|ndikufuna|kubuka|kusunga/,
    answer: `Go to Bus tickets (${SITE}/trips), choose From, To, date and passengers, pick a bus, add your details and pay the booking fee to hold your seat. No account needed.`,
  },
  {
    test: /how much|price|cost|fare|mtengo|zingati|ndalama/,
    answer: `Fares depend on the route and bus. Search your trip on the Bus tickets page (${SITE}/trips) to see each bus's price — prices are per seat, plus a booking fee once per booking.`,
  },
  {
    test: /which (routes|towns|places|cities)|where do you go|do you go to|routes?\b|destinations?|travel to|going to|bus to|buses to/,
    answer: `We sell bus tickets across Malawi, town to town and to university campuses. Search any trip on the Bus tickets page (${SITE}/trips), or see all routes: ${SITE}/routes`,
  },

  // --- Luggage (owner-approved wording, same as the WhatsApp admin entry).
  {
    test: /luggage|baggage|\bbags?\b|suitcase|katundu/,
    answer: "Bring a reasonable amount of personal luggage. Oversized items or extra bags are at the bus company's discretion and may carry a charge. Keep valuables and documents with you. For something large, type \"agent\" and we'll check with the bus company.",
  },
  // --- Facilities on board: they differ by bus company, so never promise them.
  {
    test: /wi-?fi|internet on|charg(e|ing) (my )?(phone|battery)|charging|sockets?\b|usb|plug|toilets?\b|bathroom|air ?con|aircon|\ba\/c\b|\bac\b|\btv\b|music|food|snacks?|\beat\b|drinks?\b|water on/,
    answer: "Facilities like wifi, phone charging, a toilet or air conditioning depend on the bus company and the bus, so we can't promise them. Type \"agent\" and a team member can check for your trip.",
  },

  // --- Policies we have no approved answer for -> a person.
  { test: /pets?\b|dogs?\b|cats?\b|animals?|smoking|seat number|choose (my )?seat/, outcome: "unknown" },

  // --- Anything else about us -> a person; otherwise off-topic.
  { test: /travel with hawkins|booking|payment|\bbus\b|basi|trip|operator|driver|seat|ticket|travel|journey/, outcome: "unknown" },
];

export function answerFromApprovedKnowledge(question: string): KnowledgeAnswer {
  const q = question.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return { outcome: "unrelated" };
  if (INJECTION.test(q)) return { outcome: "unsafe" };

  // Openers and thanks (English and Chichewa).
  if (/^(hi|hello|hey|yo|hola|moni|muli bwanji|mwadzuka bwanji|mwaswera bwanji)( there| team| guys| hawkins| admin)?\b[!.?]*$/.test(q) || /^good (morning|afternoon|evening)\b/.test(q)) {
    return { outcome: "answered", text: "Hi there! I can help with bus tickets, car hire, airport pickups, tours, payments and your booking — what do you need?" };
  }
  if (/^(thanks|thank you|thx|cheers|zikomo( kwambiri)?|ok(ay)?|great|cool|got it)\b[!.]*$/.test(q)) {
    return { outcome: "answered", text: "You're welcome! Anything else I can help with?" };
  }

  if (OFF_TOPIC.test(q)) return { outcome: "unrelated" };

  for (const rule of RULES) {
    if (!rule.test.test(q)) continue;
    return "answer" in rule ? { outcome: "answered", text: rule.answer } : { outcome: rule.outcome };
  }
  return { outcome: "unrelated" };
}
