// Customer requests for taxis, airport pickups and drop-offs, car hire and
// tours: the rules, with no database or network (tested in
// serviceRequests.test.ts). See db/migrations/2026_12_22d_service_requests.sql.

import { normalizeMalawiPhone } from "./phoneNumbers.ts";

export const SERVICES = ["taxi", "airport_pickup", "airport_dropoff", "car_hire", "tour"] as const;
export type ServiceKind = (typeof SERVICES)[number];
export const REQUEST_STATUSES = ["new", "contacted", "booked", "closed"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const SERVICE_LABEL: Record<ServiceKind, string> = {
  taxi: "Taxi",
  airport_pickup: "Airport pickup",
  airport_dropoff: "Airport drop-off",
  car_hire: "Car hire",
  tour: "Tour",
};

export const AIRPORTS = ["Kamuzu International Airport (LLW), Lilongwe", "Chileka International Airport (BLZ), Blantyre", "Mzuzu Airport (ZZU)"] as const;

export const isService = (value: unknown): value is ServiceKind => typeof value === "string" && (SERVICES as readonly string[]).includes(value);

export type ServiceRequestInput = {
  service: ServiceKind;
  name: string;
  phone: string;
  email: string | null;
  pickup: string | null;
  destination: string | null;
  travelDate: string | null;
  travelTime: string | null;
  asSoonAsPossible: boolean;
  passengers: number | null;
  bags: number | null;
  flightNumber: string | null;
  days: number | null;
  withDriver: boolean | null;
  details: string | null;
};

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const int = (value: unknown, min: number, max: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/**
 * A phone number we can call back: a Malawi number (stored as +265…), or a
 * foreign one written with its country code (+44 7…), for visitors.
 */
export function normalizeRequestPhone(value: unknown): string | null {
  const malawi = normalizeMalawiPhone(value);
  if (malawi) return malawi;
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw.startsWith("+") && !raw.startsWith("00")) return null;
  const digits = raw.replace(/^00/, "").replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

export const isMalawiNumber = (phone: string) => /^\+265\d{9}$/.test(phone);

/** Checks a request from the website's form. Each service asks for what it needs. */
export function parseServiceRequest(body: unknown, today: string): { ok: true; request: ServiceRequestInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!isService(b.service)) return { ok: false, error: "Choose a service" };
  const service = b.service;

  const name = text(b.name, 80);
  if (name.length < 2) return { ok: false, error: "Enter your name" };
  const phone = normalizeRequestPhone(b.phone);
  if (!phone) return { ok: false, error: "Enter a phone number we can call, e.g. 0991 234 567, or +44… if you're abroad" };
  const emailRaw = text(b.email, 120);
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) return { ok: false, error: "Check the email address" };

  const asSoonAsPossible = service === "taxi" && b.asSoonAsPossible === true;
  const travelDate = typeof b.travelDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.travelDate) ? b.travelDate : null;
  const travelTime = typeof b.travelTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.travelTime) ? b.travelTime : null;
  if (!asSoonAsPossible) {
    if (!travelDate) return { ok: false, error: service === "car_hire" ? "Choose the first day you need the car" : "Choose the date" };
    if (travelDate < today) return { ok: false, error: "The date has already passed" };
  }

  const pickup = text(b.pickup, 160) || null;
  const destination = text(b.destination, 160) || null;
  const flightNumber = text(b.flightNumber, 12).toUpperCase() || null;
  const passengers = int(b.passengers, 1, 60);
  const bags = int(b.bags, 0, 60);
  const days = int(b.days, 1, 60);
  const withDriver = typeof b.withDriver === "boolean" ? b.withDriver : null;
  const details = text(b.details, 600) || null;

  if (service === "taxi") {
    if (!pickup) return { ok: false, error: "Where should the driver pick you up?" };
    if (!destination) return { ok: false, error: "Where are you going?" };
    if (!asSoonAsPossible && !travelTime) return { ok: false, error: "Choose the pickup time, or tap As soon as possible" };
  }
  if (service === "airport_pickup") {
    if (!pickup) return { ok: false, error: "Choose the airport" };
    if (!destination) return { ok: false, error: "Where should the driver take you?" };
    if (!travelTime) return { ok: false, error: "Enter the time your flight lands" };
  }
  if (service === "airport_dropoff") {
    if (!pickup) return { ok: false, error: "Where should the driver pick you up?" };
    if (!destination) return { ok: false, error: "Choose the airport" };
    if (!travelTime) return { ok: false, error: "Enter your flight's departure time" };
  }
  if (service === "car_hire") {
    if (!pickup) return { ok: false, error: "Choose the town where you'll collect the car" };
    if (!days) return { ok: false, error: "How many days do you need the car?" };
  }
  if (service === "tour" && !destination) return { ok: false, error: "Where would you like to go?" };

  return {
    ok: true,
    request: {
      service,
      name,
      phone,
      email: emailRaw || null,
      pickup,
      destination,
      travelDate: asSoonAsPossible ? today : travelDate,
      travelTime: asSoonAsPossible ? null : travelTime,
      asSoonAsPossible,
      passengers,
      bags,
      flightNumber,
      days: service === "car_hire" ? days : null,
      withDriver: service === "car_hire" ? withDriver : null,
      details,
    },
  };
}

/** RQ-4821: short enough to read out on the phone. `random` is 0..1. */
export function referenceFrom(random: number): string {
  return `RQ-${1000 + Math.floor(random * 99000)}`;
}

function shortDate(date: string | null) {
  if (!date) return "";
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** One line of what's wanted, for the SMS, the email subject and the admin list. */
export function requestSummary(r: Pick<ServiceRequestInput, "service" | "pickup" | "destination" | "travelDate" | "travelTime" | "asSoonAsPossible" | "passengers" | "bags" | "flightNumber" | "days" | "withDriver">): string {
  const when = r.asSoonAsPossible ? "now" : [shortDate(r.travelDate), r.travelTime].filter(Boolean).join(" ");
  const people = r.passengers ? `${r.passengers} ${r.passengers === 1 ? "person" : "people"}` : "";
  const parts: string[] = [];
  if (r.service === "car_hire") {
    parts.push(r.pickup ? `in ${r.pickup}` : "", r.days ? `${r.days} day${r.days === 1 ? "" : "s"}` : "", r.withDriver === true ? "with driver" : r.withDriver === false ? "self-drive" : "", when ? `from ${when}` : "");
  } else if (r.service === "tour") {
    parts.push(r.destination ?? "", r.pickup ? `from ${r.pickup}` : "", when, people);
  } else {
    parts.push(r.pickup || r.destination ? `${r.pickup ?? "?"} → ${r.destination ?? "?"}` : "", when, r.flightNumber ? `flight ${r.flightNumber}` : "", people, r.bags ? `${r.bags} bag${r.bags === 1 ? "" : "s"}` : "");
  }
  return parts.filter(Boolean).join(", ");
}

export function displayPhone(phone: string): string {
  if (isMalawiNumber(phone)) return `0${phone.slice(4, 7)} ${phone.slice(7, 10)} ${phone.slice(10)}`;
  return phone;
}

export function adminAlertSms(reference: string, r: ServiceRequestInput, source: "web" | "whatsapp", link: string): string {
  const from = source === "whatsapp" ? " on WhatsApp" : "";
  const what = requestSummary(r);
  return `New ${SERVICE_LABEL[r.service].toLowerCase()} request ${reference}${from}: ${r.name} ${displayPhone(r.phone)}.${what ? ` ${what}.` : ""} ${link}`.slice(0, 459);
}

export function customerConfirmationSms(reference: string, r: Pick<ServiceRequestInput, "service" | "name">): string {
  const first = r.name.split(" ")[0]?.replace(/[^\p{L}'-]/gu, "").slice(0, 20);
  return `${first ? `Hi ${first}, w` : "W"}e got your ${SERVICE_LABEL[r.service].toLowerCase()} request (${reference}). Our team will call you shortly to confirm the driver and price. Travel With Hawkins`;
}

// ---- WhatsApp ------------------------------------------------------------------

/**
 * Does this WhatsApp message ask for a taxi, an airport ride, a car or a tour?
 * Bus words win, so "bus to Zomba" stays a bus question.
 */
export function detectServiceRequest(message: string): ServiceKind | null {
  const v = ` ${message.toLowerCase()} `;
  if (/\bbus(es)?\b|\bcoach\b|\bseat\b/.test(v) && !/\btaxi|airport|car hire|hire a car/.test(v)) return null;
  if (/airport|\bflight\b|chileka|kamuzu international|\bkia\b|\bllw\b|\bblz\b/.test(v)) {
    return /\b(to|for|drop( me)?( off)?( at)?|going to|catch|get to)\s+(the\s+)?(airport|chileka|kia|kamuzu international|my flight|a flight)\b/.test(v) ? "airport_dropoff" : "airport_pickup";
  }
  if (/car hire|hire (a |an )?car|rent(al)? (a )?car|car rental|self[- ]drive|need a car|a car for|\bhire\b[a-z ]{0,20}\bcar\b|(rent|hire) a (vehicle|4x4|land ?cruiser|suv)/.test(v)) return "car_hire";
  if (/\btaxis?\b|\bcab\b|\buber\b|\byango\b|pick me up|give me a lift|\bdrop me\b/.test(v)) return "taxi";
  if (/\btours?\b|safari|sightseeing|game drive|national park|day trip/.test(v)) return "tour";
  return null;
}

/** How long a WhatsApp request stays open for more details from the same chat. */
export const WHATSAPP_REQUEST_WINDOW_MS = 2 * 3_600_000;

/** The website form for each service: /request/<slug>. */
export const SERVICE_SLUG: Record<ServiceKind, string> = {
  taxi: "taxi",
  airport_pickup: "airport-pickup",
  airport_dropoff: "airport-dropoff",
  car_hire: "car-hire",
  tour: "tour",
};

export function serviceFromSlug(slug: string): ServiceKind | null {
  const found = (Object.entries(SERVICE_SLUG) as [ServiceKind, string][]).find(([, s]) => s === slug);
  return found ? found[0] : null;
}

/** Bus questions inside the 2-hour window are answered as usual, not added to the request. */
export const isBusQuestion = (message: string) => /\b(bus|buses|booking fee|my booking|seat|ticket)\b/i.test(message);
