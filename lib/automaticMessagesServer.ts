import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendAutomaticSms } from "@/lib/africasTalking";
import { sendEmail } from "@/lib/resend";
import { siteBase } from "@/lib/tickets";
import { addDays } from "@/lib/tripReviews";
import { normalizeMalawiPhone, maskPhoneNumber } from "@/lib/phoneNumbers";
import { logError, logInfo } from "@/lib/logger";
import {
  isMessageKind,
  malawiDate,
  MAX_ATTEMPTS,
  MESSAGE_INFO,
  MESSAGE_KINDS,
  notTravelling,
  operatorBookingEmail,
  operatorBookingText,
  reminderDue,
  reminderText,
  retryDelayMs,
  sampleTrip,
  summaryEmail,
  summaryWindow,
  switchKey,
  type EmailText,
  type MessageKind,
  type ReminderKind,
  type Trip,
} from "@/lib/automaticMessages";

// Every 5 minutes Supabase's scheduler calls /api/cron/automatic-messages,
// which runs two steps:
//   1. plan: adds one row to automatic_messages for each message that is due
//      and whose switch is on. dedupe_key makes a second one impossible.
//   2. send: checks the booking and the bus again, sends, and tries a failed
//      message up to three times.

const TABLE = "automatic_messages";
const HOUR = 3_600_000;
const MAX_PER_RUN = 40;
const RUN_BUDGET_MS = 40_000;
/** Bookings paid longer ago than this never trigger an alert to the bus company. */
const ALERT_MAX_AGE_MS = 24 * HOUR;
const STUCK_AFTER_MS = 15 * 60_000;
const REMINDERS: ReminderKind[] = ["trip_reminder_24h", "trip_reminder_3h"];

const portalUrl = () => `${siteBase()}/operator`;
const iso = (ms: number) => new Date(ms).toISOString();

type Row = Record<string, unknown>;
export type MessageRow = {
  id: string;
  kind: MessageKind;
  channel: string;
  booking_id: string | null;
  operator_id: string | null;
  travel_date: string | null;
  recipient: string | null;
  body: string | null;
  status: string;
  reason: string | null;
  attempts: number;
  next_attempt_at: string;
  expires_at: string;
  is_test: boolean;
  created_at: string;
  sent_at: string | null;
};

// ---- Switches --------------------------------------------------------------------

export type Switch = { kind: MessageKind; enabled: boolean; since: string | null };

/** A type with no row, or a database that can't be read, counts as off. */
export async function loadSwitches(): Promise<Switch[]> {
  const { data, error } = await supabaseAdmin.from("feature_flags").select("key, enabled, updated_at").in("key", MESSAGE_KINDS.map(switchKey));
  if (error) logError("Automatic messages: couldn't read the switches", { error: error.message });
  const byKey = new Map(((error ? [] : data) ?? []).map((r) => [String(r.key), r]));
  return MESSAGE_KINDS.map((kind) => {
    const row = byKey.get(switchKey(kind));
    return { kind, enabled: row?.enabled === true, since: (row?.updated_at as string | null) ?? null };
  });
}

// ---- Trips -----------------------------------------------------------------------

const BOOKING_COLUMNS =
  "id, booking_id, name, phone, seats, destination, journey_origin, journey_destination, pickup, boarding_stop_id, dropoff_stop_id, travel_date, status, booking_fee_status, booking_fee_paid_at, boarded_at, fare, fare_status, payment_mode, ticket_code, departure_id, operator_id";

async function toTrips(rows: Row[]): Promise<Trip[]> {
  const ids = (key: string) => Array.from(new Set(rows.map((r) => r[key]).filter(Boolean).map(String)));
  const departureIds = ids("departure_id");
  const stopIds = ids("boarding_stop_id");
  const bookingIds = ids("id");
  const [departures, stops, seats] = await Promise.all([
    departureIds.length ? supabaseAdmin.from("route_departures").select("id, departure_time, status").in("id", departureIds) : { data: [], error: null },
    stopIds.length ? supabaseAdmin.from("route_stops").select("id, minutes_after_start").in("id", stopIds) : { data: [], error: null },
    bookingIds.length ? supabaseAdmin.from("booking_seats").select("booking_id, seat_label").in("booking_id", bookingIds) : { data: [], error: null },
  ]);
  // A wrong time or a missed cancellation is worse than a late message.
  const failed = departures.error || stops.error || seats.error;
  if (failed) throw new Error(failed.message);

  const departureById = new Map(((departures.data ?? []) as Row[]).map((d) => [String(d.id), d]));
  const minutesById = new Map(((stops.data ?? []) as Row[]).map((s) => [String(s.id), Number(s.minutes_after_start) || 0]));
  const seatsById = new Map<string, string[]>();
  for (const s of (seats.data ?? []) as Row[]) seatsById.set(String(s.booking_id), [...(seatsById.get(String(s.booking_id)) ?? []), String(s.seat_label)]);

  return rows.map((b) => {
    const departure = departureById.get(String(b.departure_id));
    const [from, to] = String(b.destination ?? "").split(" - ");
    return {
      bookingId: String(b.booking_id),
      name: String(b.name ?? "").trim(),
      phone: (b.phone as string | null) ?? null,
      seats: Math.max(1, Number(b.seats) || 1),
      seatNumbers: (seatsById.get(String(b.id)) ?? []).sort((x, y) => Number(x) - Number(y)),
      from: String(b.journey_origin || from || "the start"),
      to: String(b.journey_destination || to || from || "your destination"),
      boardingPoint: (b.pickup as string | null) || null,
      getsOff: b.dropoff_stop_id ? (b.journey_destination as string | null) : null,
      travelDate: String(b.travel_date ?? "").slice(0, 10),
      departureTime: departure?.departure_time ? String(departure.departure_time).slice(0, 5) : null,
      minutesToStop: minutesById.get(String(b.boarding_stop_id)) ?? 0,
      status: String(b.status ?? "Booked"),
      departureStatus: (departure?.status as string | null) ?? null,
      feePaid: b.booking_fee_status === "paid",
      paidAt: (b.booking_fee_paid_at as string | null) ?? null,
      boarded: Boolean(b.boarded_at),
      fare: Number(b.fare) || 0,
      fareStatus: String(b.fare_status ?? "unpaid"),
      paymentMode: (b.payment_mode as string | null) ?? null,
      ticketCode: (b.ticket_code as string | null) ?? null,
      operatorId: (b.operator_id as string | null) ?? null,
    };
  });
}

const paidBusBookings = () =>
  supabaseAdmin.from("bookings").select(BOOKING_COLUMNS).eq("service_type", "intercity").eq("booking_fee_status", "paid");

/** Tomorrow's paid passengers of one bus company, by bus. */
async function loadSummary(operatorId: string, tripDate: string) {
  const { data, error } = await paidBusBookings().eq("operator_id", operatorId).eq("travel_date", tripDate).limit(500);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  const trips = await toTrips(rows);
  const departureIds = Array.from(new Set(rows.map((r) => r.departure_id).filter(Boolean).map(String)));
  const { data: departures, error: departureError } = departureIds.length
    ? await supabaseAdmin.from("route_departures").select("id, route_id").in("id", departureIds)
    : { data: [] as Row[], error: null };
  if (departureError) throw new Error(departureError.message);
  const routeIds = Array.from(new Set(((departures ?? []) as Row[]).map((d) => String(d.route_id))));
  const { data: routes, error: routeError } = routeIds.length
    ? await supabaseAdmin.from("routes").select("id, origin_district, destination_district, destination_label").in("id", routeIds)
    : { data: [] as Row[], error: null };
  if (routeError) throw new Error(routeError.message);
  const routeById = new Map(((routes ?? []) as Row[]).map((r) => [String(r.id), `${r.origin_district} to ${r.destination_district || r.destination_label || "the end"}`]));
  const labelByDeparture = new Map(((departures ?? []) as Row[]).map((d) => [String(d.id), routeById.get(String(d.route_id))]));

  const groups = new Map<string, { label: string; time: string | null; passengers: Trip[] }>();
  trips.forEach((trip, i) => {
    if (notTravelling(trip)) return;
    const departureId = rows[i].departure_id ? String(rows[i].departure_id) : "";
    const label = labelByDeparture.get(departureId) ?? `${trip.from} to ${trip.to}`;
    const key = departureId || label;
    const group = groups.get(key) ?? { label, time: trip.departureTime, passengers: [] };
    group.passengers.push(trip);
    groups.set(key, group);
  });
  return Array.from(groups.values())
    .map((g) => ({ ...g, passengers: g.passengers.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => String(a.time ?? "99").localeCompare(String(b.time ?? "99")));
}

// ---- Step 1: plan ----------------------------------------------------------------

type Planned = { kind: MessageKind; channel: string; dedupe_key: string; booking_id: string | null; operator_id: string | null; travel_date: string; next_attempt_at: string; expires_at: string };

export async function planMessages(now: number, switches: Switch[]): Promise<Planned[]> {
  const on = new Map(switches.filter((s) => s.enabled).map((s) => [s.kind, s]));
  const today = malawiDate(now);
  const planned: Planned[] = [];
  const add = (kind: MessageKind, key: string, trip: { bookingId: string | null; operatorId: string | null; travelDate: string }, until: number) =>
    planned.push({
      kind,
      channel: MESSAGE_INFO[kind].channel,
      dedupe_key: `${kind}:${key}`,
      booking_id: trip.bookingId,
      operator_id: trip.operatorId,
      travel_date: trip.travelDate,
      next_attempt_at: iso(now),
      expires_at: iso(until),
    });

  const reminders = REMINDERS.filter((kind) => on.has(kind));
  if (reminders.length) {
    const { data, error } = await paidBusBookings().gte("travel_date", addDays(today, -1)).lte("travel_date", addDays(today, 2)).limit(1000);
    if (error) throw new Error(error.message);
    for (const trip of await toTrips((data ?? []) as Row[]))
      for (const kind of reminders) {
        const window = reminderDue(kind, trip, now);
        // The date is in the key, so a trip moved to a new date is reminded again.
        if (window) add(kind, `${trip.bookingId}:${trip.travelDate}`, trip, window.until);
      }
  }

  for (const kind of ["operator_booking_sms", "operator_booking_email"] as const) {
    const setting = on.get(kind);
    if (!setting) continue;
    // Never for bookings paid before the switch was turned on.
    const since = Math.max(now - ALERT_MAX_AGE_MS, setting.since ? Date.parse(setting.since) : now);
    const { data, error } = await paidBusBookings().gte("booking_fee_paid_at", iso(since)).not("operator_id", "is", null).limit(500);
    if (error) throw new Error(error.message);
    for (const trip of await toTrips((data ?? []) as Row[]))
      if (!notTravelling(trip) && trip.travelDate >= today) add(kind, trip.bookingId, trip, Date.parse(trip.paidAt ?? iso(now)) + ALERT_MAX_AGE_MS);
  }

  const summary = on.has("operator_evening_summary") ? summaryWindow(now) : null;
  if (summary) {
    const { data, error } = await paidBusBookings().eq("travel_date", summary.tripDate).not("operator_id", "is", null).limit(1000);
    if (error) throw new Error(error.message);
    const operators = new Set((await toTrips((data ?? []) as Row[])).filter((t) => !notTravelling(t)).map((t) => String(t.operatorId)));
    for (const operatorId of operators)
      add("operator_evening_summary", `${operatorId}:${summary.tripDate}`, { bookingId: null, operatorId, travelDate: summary.tripDate }, summary.until);
  }
  return planned;
}

/** Adds the rows that aren't there yet. Two overlapping runs can't add the same one twice. */
async function savePlan(planned: Planned[]): Promise<number> {
  if (!planned.length) return 0;
  const known = new Set<string>();
  for (let i = 0; i < planned.length; i += 100) {
    const { data, error } = await supabaseAdmin.from(TABLE).select("dedupe_key").in("dedupe_key", planned.slice(i, i + 100).map((p) => p.dedupe_key));
    if (error) throw new Error(error.message);
    for (const row of data ?? []) known.add(String(row.dedupe_key));
  }
  let added = 0;
  for (const row of planned) {
    if (known.has(row.dedupe_key)) continue;
    const { error } = await supabaseAdmin.from(TABLE).insert({ ...row, status: "queued", attempts: 0, is_test: false });
    if (!error) added += 1;
    else if (error.code !== "23505") throw new Error(error.message);
  }
  return added;
}

// ---- Step 2: send ----------------------------------------------------------------

type OperatorContact = { display_name: string; contact_email: string | null; contact_phone: string | null };
type Ready = { ok: true; recipient: string; sms?: string; email?: EmailText } | { ok: false; reason: string };

/** Reads everything again and writes the message, so a change since planning is never missed. */
async function prepare(row: MessageRow, now: number): Promise<Ready> {
  const toOperator = MESSAGE_INFO[row.kind].to === "operator";
  let operator: OperatorContact | null = null;
  if (toOperator) {
    const { data, error } = await supabaseAdmin.from("operators").select("display_name, contact_email, contact_phone, status").eq("id", row.operator_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { ok: false, reason: "The bus company no longer exists" };
    operator = data as OperatorContact;
  }
  const email = operator?.contact_email?.trim() || "";

  if (row.kind === "operator_evening_summary") {
    if (!email.includes("@")) return { ok: false, reason: "The bus company has no email address" };
    const trips = await loadSummary(String(row.operator_id), String(row.travel_date).slice(0, 10));
    if (!trips.length) return { ok: false, reason: "No paid passengers any more" };
    return { ok: true, recipient: email, email: summaryEmail(operator!.display_name, String(row.travel_date).slice(0, 10), trips, portalUrl()) };
  }

  const { data: booking, error } = await supabaseAdmin.from("bookings").select(`${BOOKING_COLUMNS}, customer_id`).eq("booking_id", row.booking_id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!booking) return { ok: false, reason: "The booking no longer exists" };
  const [trip] = await toTrips([booking as Row]);
  const reason = notTravelling(trip);
  if (reason) return { ok: false, reason };

  if (row.kind === "operator_booking_sms") {
    const phone = normalizeMalawiPhone(operator?.contact_phone);
    return phone ? { ok: true, recipient: phone, sms: operatorBookingText(trip) } : { ok: false, reason: "The bus company has no Malawi phone number" };
  }
  if (row.kind === "operator_booking_email") {
    return email.includes("@")
      ? { ok: true, recipient: email, email: operatorBookingEmail(trip, operator!.display_name, portalUrl()) }
      : { ok: false, reason: "The bus company has no email address" };
  }

  // Trip reminders.
  if (trip.travelDate !== String(row.travel_date).slice(0, 10)) return { ok: false, reason: "The trip moved to another date" };
  if (trip.boarded) return { ok: false, reason: "Already on the bus" };
  if (!reminderDue(row.kind, trip, now)) return { ok: false, reason: "The bus time changed" };
  const customerId = (booking as Row).customer_id;
  if (customerId) {
    const { data: preferences } = await supabaseAdmin.from("customer_preferences").select("notify_trip_reminder").eq("customer_id", customerId).maybeSingle();
    if (preferences?.notify_trip_reminder === false) return { ok: false, reason: "The traveller switched reminders off" };
  }
  const phone = normalizeMalawiPhone(trip.phone);
  return phone ? { ok: true, recipient: phone, sms: reminderText(row.kind, trip, now) } : { ok: false, reason: "Not a Malawi phone number" };
}

async function deliver(message: { recipient: string; sms?: string; email?: EmailText }, context: Record<string, unknown>): Promise<{ ok: boolean; id?: string; reason?: string }> {
  if (message.sms) {
    const result = await sendAutomaticSms({ phone: message.recipient, message: message.sms, context });
    return result.success ? { ok: true, id: result.messageId } : { ok: false, reason: `SMS not accepted (${result.status})` };
  }
  const result = await sendEmail({ to: message.recipient, subject: message.email!.subject, html: message.email!.html });
  if (result.success) return { ok: true, id: (result as { data?: { data?: { id?: string } | null } }).data?.data?.id };
  const error = (result as { error?: { message?: string } }).error;
  return { ok: false, reason: `Email not accepted (${String(error?.message ?? "unknown").slice(0, 120)})` };
}

export type MessageRun = { planned: number; sent: number; retrying: number; failed: number; skipped: number };

async function sendQueued(now: () => number, switches: Switch[], run: MessageRun): Promise<void> {
  const started = now();
  const on = new Set(switches.filter((s) => s.enabled).map((s) => s.kind));
  const finish = (row: MessageRow, patch: Row) => supabaseAdmin.from(TABLE).update({ ...patch, updated_at: iso(now()) }).eq("id", row.id);

  // Stopped halfway in an earlier run: it may have gone out, so a person decides.
  await supabaseAdmin
    .from(TABLE)
    .update({ status: "failed", reason: "Stopped while sending. It may have gone out", updated_at: iso(started) })
    .eq("status", "sending")
    .lt("updated_at", iso(started - STUCK_AFTER_MS));

  const { data, error } = await supabaseAdmin
    .from(TABLE)
    .select("*")
    .eq("status", "queued")
    .lte("next_attempt_at", iso(started))
    .order("next_attempt_at", { ascending: true })
    .limit(MAX_PER_RUN);
  if (error) throw new Error(error.message);

  for (const row of (data ?? []) as MessageRow[]) {
    if (now() - started > RUN_BUDGET_MS) break;
    if (!isMessageKind(row.kind)) continue;
    const reason = !on.has(row.kind) ? "This message was switched off" : Date.parse(row.expires_at) <= now() ? "Too late to send" : null;
    let ready: Ready;
    try {
      ready = reason ? { ok: false, reason } : await prepare(row, now());
    } catch (cause) {
      // The database didn't answer. Nothing was sent, so the next run tries again.
      logError("Automatic messages: couldn't prepare a message", { id: row.id, kind: row.kind, error: cause instanceof Error ? cause.message : "unknown" });
      continue;
    }
    if (!ready.ok) {
      await finish(row, { status: "skipped", reason: ready.reason }).eq("status", "queued");
      run.skipped += 1;
      continue;
    }

    // Claim it first, so two overlapping runs never send it twice.
    const attempts = row.attempts + 1;
    const { data: claimed } = await finish(row, { status: "sending", attempts, reason: null, recipient: ready.recipient, body: ready.sms ?? ready.email!.subject })
      .eq("status", "queued")
      .eq("attempts", row.attempts)
      .select("id");
    if (!Array.isArray(claimed) || claimed.length === 0) continue;

    const result = await deliver(ready, { automaticMessageId: row.id, kind: row.kind });
    if (result.ok) {
      await finish(row, { status: "sent", sent_at: iso(now()), provider_message_id: result.id ?? null });
      run.sent += 1;
    } else if (attempts < MAX_ATTEMPTS) {
      await finish(row, { status: "queued", reason: result.reason, next_attempt_at: iso(now() + retryDelayMs(attempts)) });
      run.retrying += 1;
    } else {
      await finish(row, { status: "failed", reason: result.reason });
      run.failed += 1;
    }
  }
}

export async function runAutomaticMessages(now: () => number = Date.now): Promise<MessageRun> {
  const run: MessageRun = { planned: 0, sent: 0, retrying: 0, failed: 0, skipped: 0 };
  const switches = await loadSwitches();
  try {
    run.planned = await savePlan(await planMessages(now(), switches));
  } catch (error) {
    logError("Automatic messages: planning failed", { error: error instanceof Error ? error.message : "unknown" });
  }
  try {
    await sendQueued(now, switches, run);
  } catch (error) {
    logError("Automatic messages: sending failed", { error: error instanceof Error ? error.message : "unknown" });
  }
  if (run.planned || run.sent || run.failed || run.retrying) logInfo("Automatic messages", { ...run });
  return run;
}

// ---- Admin page ------------------------------------------------------------------

/** Tests only ever go to the team's own phone and email, set on the server. */
export function testRecipients(): { phone: string | null; email: string | null } {
  const email = process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || "";
  return { phone: normalizeMalawiPhone(process.env.ADMIN_NOTIFICATION_PHONE) ?? null, email: email.includes("@") ? email : null };
}

export function maskedTestRecipients() {
  const { phone, email } = testRecipients();
  return { phone: phone ? maskPhoneNumber(phone) : null, email: email ? email.replace(/^(.).*(@.*)$/, "$1***$2") : null };
}

export function exampleMessage(kind: MessageKind, now: number): { sms?: string; email?: EmailText } {
  const trip = sampleTrip(now);
  const operator = "Example Bus Company";
  if (kind === "trip_reminder_24h") return { sms: reminderText(kind, trip, now) };
  if (kind === "trip_reminder_3h") return { sms: reminderText(kind, { ...trip, travelDate: malawiDate(now) }, now) };
  if (kind === "operator_booking_sms") return { sms: operatorBookingText(trip) };
  if (kind === "operator_booking_email") return { email: operatorBookingEmail(trip, operator, portalUrl()) };
  const second: Trip = { ...trip, name: "Chikondi Phiri", bookingId: "BK-EXAMPLE2", seats: 1, seatNumbers: ["4"], fareStatus: "paid" };
  return { email: summaryEmail(operator, trip.travelDate, [{ label: `${trip.from} to ${trip.to}`, time: trip.departureTime, passengers: [second, trip] }], portalUrl()) };
}

export async function sendTestMessage(kind: MessageKind, now = Date.now()): Promise<{ ok: true } | { ok: false; error: string }> {
  const { phone, email } = testRecipients();
  const example = exampleMessage(kind, now);
  const recipient = example.sms ? phone : email;
  if (!recipient) return { ok: false, error: example.sms ? "No team phone number is set for tests" : "No team email address is set for tests" };
  const message = {
    recipient,
    sms: example.sms ? `TEST. ${example.sms}` : undefined,
    email: example.email ? { ...example.email, subject: `TEST. ${example.email.subject}` } : undefined,
  };
  const result = await deliver(message, { test: true, kind });
  const { error } = await supabaseAdmin.from(TABLE).insert({
    kind,
    channel: MESSAGE_INFO[kind].channel,
    dedupe_key: `test:${kind}:${now}`,
    recipient,
    body: message.sms ?? message.email!.subject,
    status: result.ok ? "sent" : "failed",
    reason: result.reason ?? null,
    attempts: 1,
    is_test: true,
    expires_at: iso(now),
    sent_at: result.ok ? iso(now) : null,
    provider_message_id: result.id ?? null,
  });
  if (error) logError("Automatic messages: couldn't record a test", { error: error.message });
  if (result.ok && !error) return { ok: true };
  return { ok: false, error: result.reason ?? "The test was sent but couldn't be recorded. Try again" };
}

/** Which types have had a test that went through. Only those can be switched on. */
export async function testedKinds(): Promise<Set<MessageKind>> {
  const { data, error } = await supabaseAdmin.from(TABLE).select("kind").eq("is_test", true).eq("status", "sent").limit(500);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.kind as MessageKind));
}
