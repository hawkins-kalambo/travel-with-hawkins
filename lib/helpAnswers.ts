import { DATE_CHANGE_RULE, FARE_REFUND_RULE, FEE_REFUND_RULE, FEE_RULE, NEVER_ASK_RULE, OPERATOR_CHECK, REFUND_TIME_RULE } from "@/lib/bookingPolicy";

// The Help Centre's answers. Each one is a rule the site already follows or a
// step it already has (lib/bookingPolicy.ts, lib/websiteChat/knowledge.ts), so
// the page, the chat and the terms agree. Change a rule there first.

export const HELP_TOPICS = {
  booking: "Booking a bus",
  paying: "Paying",
  changes: "Changes and refunds",
  travel: "Your ticket and travel day",
  services: "Cars, airport and tours",
  safety: "Your account and safety",
} as const;
export type HelpTopic = keyof typeof HELP_TOPICS;

export type HelpAnswer = {
  /** Also the link: /help#refund */
  id: string;
  topic: HelpTopic;
  q: string;
  a: string[];
  link?: { href: string; label: string };
  /** Other words people search with. */
  words?: string;
};

export const helpAnswers: HelpAnswer[] = [
  // --- Booking a bus ---
  { id: "book", topic: "booking", q: "How do I book a bus?", a: ["Choose where you travel from and to, the date and how many people. Pick a bus, add the names, and pay the booking fee to hold your seats."], link: { href: "/trips", label: "Find a bus" }, words: "ticket reserve buy seat start kubuka" },
  { id: "no-account", topic: "booking", q: "Do I need an account?", a: ["No. Your name and phone number are enough. With an account you see all your bookings in one place."], words: "sign up register login" },
  { id: "group", topic: "booking", q: "Can I book for my family or a group?", a: ["Yes, up to 10 people in one booking. The bus fare and the booking fee are for each seat."], words: "friends children many people passengers others" },
  { id: "no-bus", topic: "booking", q: "What if there is no bus on my day?", a: ["Leave your phone number on the results page and we text you when a bus is listed. You can also send us a request, and we look for a bus."], link: { href: "/trips", label: "Search again" }, words: "not available empty route none found" },
  { id: "student-id", topic: "booking", q: "Why do you ask for a student ID?", a: ["Only for campus trips, to or from a university. Trips from town to town don't need one."], words: "university campus mzuni student" },

  // --- Paying ---
  { id: "pay-now", topic: "paying", q: "What do I pay now?", a: [`Only the booking fee. ${FEE_RULE}`, "You see the amount before you pay. The bus fare comes after: pay it online, or in cash when you board."], words: "how much price cost fare booking fee cash mtengo" },
  { id: "pay-how", topic: "paying", q: "How can I pay?", a: ["With Airtel Money, TNM Mpamba or a bank card, on the secure PayChangu page. Visitors can use a card from abroad."], words: "mobile money airtel mpamba tnm visa mastercard card method" },
  { id: "hold", topic: "paying", q: "How long do you hold my seat?", a: ["48 hours after you book. If the booking fee is not paid by then, the seat is released and you can book again."], words: "deadline expire time limit keep" },
  { id: "not-showing", topic: "paying", q: "I paid, but my booking says unpaid", a: ["Don't pay again. Send us your booking ID and we check the payment for you."], link: { href: "/contact", label: "Contact us" }, words: "payment failed pending missing deducted twice money taken" },

  // --- Changes and refunds ---
  { id: "refund", topic: "changes", q: "Can I get my money back?", a: [FARE_REFUND_RULE, FEE_REFUND_RULE, REFUND_TIME_RULE], link: { href: "/refunds", label: "See each case" }, words: "refund cancel cancelled money return" },
  { id: "change-date", topic: "changes", q: "Can I travel on another day?", a: [`${DATE_CHANGE_RULE} Send us your booking ID and the new date.`], link: { href: "/contact", label: "Contact us" }, words: "change date reschedule move postpone" },
  { id: "bus-cancelled", topic: "changes", q: "What if the bus company cancels?", a: ["You get back everything you paid: the bus fare and the booking fee."], link: { href: "/refunds", label: "Refunds and safe booking" }, words: "cancelled bus refund operator" },

  // --- Ticket and travel day ---
  { id: "ticket", topic: "travel", q: "Where is my ticket?", a: ["We send your booking ID by SMS, and by email if you gave one. You can open your ticket any time with your booking ID and phone number."], link: { href: "/payment", label: "Find my booking" }, words: "booking id confirmation receipt lost find" },
  { id: "no-sms", topic: "travel", q: "The SMS did not come", a: ["Open your booking with your booking ID and check that your phone number is right. If you don't have the ID, send us your name and phone number."], link: { href: "/payment", label: "Find my booking" }, words: "message text email not received" },
  { id: "time-place", topic: "travel", q: "When and where do I board?", a: ["The time and the pickup place are on each bus in the results, and on your ticket. If a route has no time yet, the bus company confirms it by SMS."], words: "departure time pickup point station stage schedule timetable" },
  { id: "luggage", topic: "travel", q: "How much luggage can I bring?", a: ["Bring a normal amount of personal luggage. The bus company decides about very large or extra bags, and may charge for them. Keep valuables and documents with you."], words: "bags baggage suitcase katundu" },
  { id: "on-board", topic: "travel", q: "Is there wifi, a toilet or phone charging?", a: ["It depends on the bus. Ask us before you travel and we check with the bus company."], words: "facilities air conditioning ac socket food" },

  // --- Cars, airport and tours ---
  { id: "service-how", topic: "services", q: "How do I get a car, a taxi or a tour?", a: ["Send us your trip. We call you with a car or a driver and the price. You decide after that."], words: "request hire taxi tour how it works" },
  { id: "service-price", topic: "services", q: "What does it cost?", a: ["We tell you the price on the phone before you agree. It is for the whole vehicle, not for each person. Car hire is priced by the day."], words: "price how much fare per day taxi car tour" },
  { id: "car-driver", topic: "services", q: "Can I hire a car without a driver?", a: ["Yes. Choose \"I drive\" when you ask for the car."], link: { href: "/car-hire", label: "Hire a car" }, words: "self drive own rent" },
  { id: "airports", topic: "services", q: "Which airports do you go to?", a: ["Kamuzu International (LLW) in Lilongwe, Chileka (BLZ) in Blantyre and Mzuzu (ZZU)."], link: { href: "/airport-taxi", label: "Ask for a pickup" }, words: "airport flight lilongwe blantyre chileka kamuzu" },
  { id: "late-flight", topic: "services", q: "What if my flight is late?", a: ["Give us your flight number when you ask for the pickup. It helps the driver follow the flight. You can also message us from the airport."], words: "delay delayed flight number wait" },
  { id: "find-driver", topic: "services", q: "How do I find my driver at the airport?", a: ["When we call you, we tell you who is coming and agree with you where to meet. If you can't find the driver, call us or message us on WhatsApp."], link: { href: "/contact", label: "Contact us" }, words: "meet meeting arrivals pickup sign where wait airport" },
  { id: "tour-where", topic: "services", q: "Can I go to a place that is not on the list?", a: ["Yes. Type any place in Malawi, and tell us how many people are coming."], link: { href: "/tours", label: "Plan a trip" }, words: "tour destination lake park mountain other" },

  // --- Account and safety ---
  { id: "really-you", topic: "safety", q: "How do I know a message is really from you?", a: [NEVER_ASK_RULE, "Pay only on the PayChangu page that opens from your booking. Don't send money to a personal number."], link: { href: "/refunds#really-us", label: "Our real contacts" }, words: "scam fraud pin otp fake safe trust" },
  { id: "companies", topic: "safety", q: "Who runs the buses?", a: [`Bus companies run the trips, and we sell their seats. ${OPERATOR_CHECK} You see the company's name before you pay.`], words: "operator checked licence insurance safe" },
  { id: "password", topic: "safety", q: "I forgot my password", a: ["On the sign-in page, tap \"Forgot Password?\" and follow the link we send to your email."], link: { href: "/customer/login", label: "Sign in" }, words: "login reset locked out account" },
];

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, " ");
const SMALL = new Set(["a", "an", "the", "i", "my", "me", "is", "it", "to", "do", "did", "does", "can", "how", "what", "of", "for", "in", "on", "and", "you", "your", "we", "if", "when", "where", "was", "are", "be", "have", "has", "want", "need", "please"]);

/** Finds answers by the words people type. The question itself counts most. */
export function searchHelp(query: string): HelpAnswer[] {
  const words = plain(query).split(/\s+/).filter((word) => word.length > 1 && !SMALL.has(word));
  if (!words.length) return [];
  return helpAnswers
    .map((answer) => {
      const [q, extra, body] = [plain(answer.q), plain(answer.words ?? ""), plain(answer.a.join(" "))];
      const has = (text: string, word: string) => text.split(/\s+/).some((other) => other.startsWith(word) || (word.length > 4 && other.length > 3 && word.startsWith(other)));
      const score = words.reduce((sum, word) => sum + (has(q, word) ? 4 : 0) + (has(extra, word) ? 3 : 0) + (has(body, word) ? 1 : 0), 0);
      return { answer, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((row) => row.answer);
}
