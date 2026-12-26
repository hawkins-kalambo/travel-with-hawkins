import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { logError } from "@/lib/logger";
import { loadAllBalances } from "@/lib/operatorEarnings";

// Everything waiting for the admin team, in one list. Each group says what
// is waiting, how many, and where it is handled; up to five entries open the
// exact item. Every group is read on its own, so one failing table shows as
// "couldn't check" instead of breaking the whole page.

export type QueueTone = "urgent" | "review" | "info";
export type QueueEntry = { label: string; detail?: string; href: string; /** Someone to call back. */ phone?: string };
export type QueueGroup = {
  key: string;
  title: string;
  count: number;
  tone: QueueTone;
  href: string;
  action: string;
  entries: QueueEntry[];
  failed?: boolean;
};
export type WorkQueue = {
  groups: QueueGroup[];
  summary: { bookingsWeek: number; seatsWeek: number; feesWeek: number; tripsNextWeek: number; seatsSoldNextWeek: number };
  /** Seats booked on each of the last 14 days, and how many are paid. */
  days: { date: string; paid: number; unpaid: number }[];
  checkedAt: string;
};

const MAX_ENTRIES = 5;
const DAY = 86_400_000;

function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function shortDate(isoDate: string): string {
  return new Date(`${isoDate.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

type Rows = Record<string, unknown>[];

async function rows(label: string, query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Rows | null> {
  const { data, error } = await query;
  if (error) {
    logError("Work queue check failed", { check: label, error: (error as { message?: string }).message ?? String(error) });
    return null;
  }
  return (data ?? []) as Rows;
}

export async function buildWorkQueue(now = new Date()): Promise<WorkQueue> {
  const today = malawiToday(now);
  const in2 = addDays(today, 2);
  const in7 = addDays(today, 7);
  const in30 = addDays(today, 30);
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();

  const { data: operatorRows } = await supabaseAdmin.from("operators").select("id, display_name, application_status, logo_status, is_test");
  // Companies we only use for trying things out never count as business.
  const tests = new Set(((operatorRows ?? []) as Rows).filter((o) => o.is_test === true).map((o) => String(o.id)));
  const real = (row: Record<string, unknown>) => !tests.has(String(row.operator_id));
  const names = new Map(((operatorRows ?? []) as Rows).map((o) => [String(o.id), String(o.display_name ?? "Operator")]));
  const operatorName = (id: unknown) => names.get(String(id)) ?? "Operator";

  const groups: QueueGroup[] = [];
  const add = (group: Omit<QueueGroup, "count" | "entries">, list: Rows | null, entry: (row: Record<string, unknown>) => QueueEntry, count?: number) => {
    if (list === null) {
      groups.push({ ...group, count: 0, entries: [], failed: true });
      return;
    }
    const total = count ?? list.length;
    if (total === 0) return;
    groups.push({ ...group, count: total, entries: list.slice(0, MAX_ENTRIES).map(entry) });
  };

  const [
    chatsWaiting,
    whatsappWaiting,
    conversations,
    routesWaiting,
    applications,
    services,
    vehicles,
    photos,
    drivers,
    docsPending,
    docsExpiring,
    unpaid,
    incidents,
    ambassadors,
    routeRequests,
    customerRequests,
  ] = await Promise.all([
    rows("website chat", supabaseAdmin.from("website_chat_conversations").select("conversation_id, updated_at, last_message_at").eq("status", "waiting").order("updated_at", { ascending: true }).limit(50)),
    rows("whatsapp", supabaseAdmin.from("whatsapp_conversations").select("conversation_id, last_message_preview, updated_at").eq("status", "waiting").order("updated_at", { ascending: true }).limit(50)),
    rows("operator messages", supabaseAdmin.from("operator_conversations").select("operator_id, last_message_at, last_message_preview, admin_last_read_at, last_sender_kind").eq("last_sender_kind", "operator").limit(200)),
    rows("route reviews", supabaseAdmin.from("routes").select("id, operator_id, origin_district, destination_district, review_status, pending_fare, pending_stops, submitted_at").or("review_status.eq.submitted,pending_fare.not.is.null,pending_stops.not.is.null").order("submitted_at", { ascending: true }).limit(50)),
    rows("applications", supabaseAdmin.from("operators").select("id, display_name, application_status, created_at").in("application_status", ["submitted", "under_review"]).order("created_at", { ascending: true }).limit(50)),
    rows("service approvals", supabaseAdmin.from("service_approvals").select("id, operator_id, service_type, created_at").eq("status", "pending").limit(50)),
    rows("vehicles", supabaseAdmin.from("vehicles").select("id, operator_id, registration_number, display_name, created_at").eq("status", "pending").order("created_at", { ascending: true }).limit(50)),
    rows("photos", supabaseAdmin.from("vehicle_photos").select("id, operator_id, vehicle_id").eq("status", "pending").limit(100)),
    rows("drivers", supabaseAdmin.from("drivers").select("id, operator_id, full_name").eq("status", "pending").limit(50)),
    rows("documents", supabaseAdmin.from("operator_documents").select("id, operator_id, document_type, created_at").eq("status", "pending").order("created_at", { ascending: true }).limit(50)),
    rows("expiring documents", supabaseAdmin.from("operator_documents").select("id, operator_id, document_type, expires_at, status").in("status", ["verified", "expiring", "expired"]).lte("expires_at", `${in30}T23:59:59+02:00`).order("expires_at", { ascending: true }).limit(50)),
    rows("unpaid bookings", supabaseAdmin.from("bookings").select("booking_id, name, phone, destination, travel_date, seats, status, operator_id, booking_expires_at").eq("booking_fee_status", "unpaid").gte("travel_date", today).lte("travel_date", in2).not("status", "in", "(Cancelled,Expired,Completed)").order("travel_date", { ascending: true }).limit(50)),
    rows("incidents", supabaseAdmin.from("incidents").select("id, case_number, title, severity, status").in("status", ["open", "acknowledged", "investigating"]).order("created_at", { ascending: true }).limit(50)),
    rows("ambassador applications", supabaseAdmin.from("ambassador_applications").select("id, full_name, university, created_at").eq("status", "pending").order("created_at", { ascending: true }).limit(50)),
    rows("route requests", supabaseAdmin.from("route_requests").select("id, origin, destination, travel_date, created_at").eq("status", "new").order("created_at", { ascending: true }).limit(50)),
    rows("customer requests", supabaseAdmin.from("service_requests").select("id, reference, service, name, phone, pickup, destination, created_at").eq("status", "new").order("created_at", { ascending: true }).limit(50)),
  ]);

  // Taxi, airport, car hire and tour requests: someone is waiting for a call.
  add({ key: "customer-requests", title: "", tone: "urgent", href: "/admin/requests", action: "Call them back" }, customerRequests, (r) => ({
    label: String(r.name ?? "Customer"),
    detail: [String(r.service ?? "").replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase()), r.pickup && r.destination ? `${r.pickup} to ${r.destination}` : r.destination ?? r.pickup].filter(Boolean).join(", ") || undefined,
    href: `/admin/requests?id=${r.id}`,
    phone: r.phone ? String(r.phone) : undefined,
  }));

  // People waiting first.
  add({ key: "website-chat", title: "", tone: "urgent", href: "/admin/communication?tab=website", action: "Open live chat" }, chatsWaiting, (r) => ({
    label: "Customer waiting on live chat",
    detail: r.updated_at ? `since ${new Date(String(r.updated_at)).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" })}` : undefined,
    href: `/admin/communication?tab=website&conversation=${r.conversation_id}`,
  }));
  add({ key: "whatsapp", title: "", tone: "urgent", href: "/admin/communication?tab=whatsapp", action: "Open WhatsApp inbox" }, whatsappWaiting, (r) => ({
    label: r.last_message_preview ? `“${String(r.last_message_preview).slice(0, 70)}”` : "Customer waiting on WhatsApp",
    href: `/admin/communication?tab=whatsapp&conversation=${r.conversation_id}`,
  }));
  const unreadOperators = conversations?.filter((c) => !c.admin_last_read_at || String(c.last_message_at) > String(c.admin_last_read_at)) ?? null;
  add({ key: "operator-messages", title: "", tone: "urgent", href: "/admin/operator-messages", action: "Open messages" }, unreadOperators, (r) => ({
    label: operatorName(r.operator_id),
    detail: r.last_message_preview ? `“${String(r.last_message_preview).slice(0, 70)}”` : undefined,
    href: `/admin/operator-messages?operator=${r.operator_id}`,
  }));
  add({ key: "unpaid-soon", title: "", tone: "urgent", href: "/admin/bookings?view=unpaid", action: "Open bookings" }, unpaid && unpaid.filter((r) => real(r) && !(r.booking_expires_at && Date.parse(String(r.booking_expires_at)) < now.getTime())), (r) => ({
    label: String(r.name ?? "Customer"),
    detail: [String(r.destination ?? "").replace(" - ", " to "), shortDate(String(r.travel_date)).replace(",", ""), plural(Number(r.seats) || 1, "seat")].filter(Boolean).join(", "),
    href: `/admin/bookings/${encodeURIComponent(String(r.booking_id))}`,
    phone: r.phone ? String(r.phone) : undefined,
  }));
  add({ key: "incidents", title: "", tone: "urgent", href: "/admin/incidents", action: "Open incidents" }, incidents, (r) => ({
    label: `${r.case_number}: ${r.title}`,
    detail: `${r.severity} · ${String(r.status).replace(/_/g, " ")}`,
    href: "/admin/incidents",
  }));

  // Reviews.
  add({ key: "route-reviews", title: "", tone: "review", href: "/admin/route-reviews", action: "Review routes" }, routesWaiting, (r) => ({
    label: `${operatorName(r.operator_id)}: ${r.origin_district}${r.destination_district ? ` to ${r.destination_district}` : ""}`,
    detail: r.review_status === "submitted" ? "New or changed route" : r.pending_stops ? "New stops and prices" : `New fare MWK ${Number(r.pending_fare).toLocaleString("en-US")}`,
    href: "/admin/route-reviews",
  }));
  add({ key: "applications", title: "", tone: "review", href: "/admin/operators", action: "Review applications" }, applications, (r) => ({
    label: String(r.display_name ?? "Operator"),
    detail: String(r.application_status).replace(/_/g, " "),
    href: `/admin/operators/${r.id}`,
  }));
  add({ key: "services", title: "", tone: "review", href: "/admin/operators", action: "Review services" }, services, (r) => ({
    label: operatorName(r.operator_id),
    detail: ({ intercity: "Bus service", taxi: "Airport & taxi", car_hire: "Car hire" } as Record<string, string>)[String(r.service_type)] ?? String(r.service_type),
    href: `/admin/operators/${r.operator_id}`,
  }));
  add({ key: "vehicles", title: "", tone: "review", href: "/admin/operators", action: "Review buses" }, vehicles, (r) => ({
    label: `${operatorName(r.operator_id)}: ${[r.display_name, r.registration_number].filter(Boolean).join(", ")}`,
    href: `/admin/operators/${r.operator_id}#fleet`,
  }));
  const pendingLogos = (operatorRows as Rows | null)?.filter((o) => o.logo_status === "pending") ?? [];
  const mediaRows: Rows | null = photos === null ? null : [
    ...pendingLogos.map((o) => ({ operator_id: o.id, what: "New logo" })),
    ...Object.entries(photos.reduce<Record<string, number>>((acc, p) => ({ ...acc, [String(p.operator_id)]: (acc[String(p.operator_id)] ?? 0) + 1 }), {})).map(([id, n]) => ({ operator_id: id, what: plural(n, "bus photo") })),
  ];
  add({ key: "media", title: "", tone: "review", href: "/admin/operators", action: "Review photos" }, mediaRows, (r) => ({
    label: operatorName(r.operator_id),
    detail: String(r.what),
    href: `/admin/operators/${r.operator_id}#fleet`,
  }), mediaRows ? pendingLogos.length + (photos?.length ?? 0) : 0);
  add({ key: "drivers", title: "", tone: "review", href: "/admin/operators", action: "Review drivers" }, drivers, (r) => ({
    label: `${operatorName(r.operator_id)}: ${r.full_name ?? "Driver"}`,
    href: `/admin/operators/${r.operator_id}#fleet`,
  }));
  add({ key: "documents", title: "", tone: "review", href: "/admin/operators", action: "Check documents" }, docsPending, (r) => ({
    label: `${operatorName(r.operator_id)}: ${String(r.document_type ?? "document").replace(/_/g, " ")}`,
    href: `/admin/operators/${r.operator_id}#documents`,
  }));
  add({ key: "ambassador-applications", title: "", tone: "review", href: "/admin/applications", action: "Review applications" }, ambassadors, (r) => ({
    label: String(r.full_name ?? "Applicant"),
    detail: r.university ? String(r.university) : undefined,
    href: "/admin/applications",
  }));

  // Operators owed money from fares paid online.
  let balances: Rows | null = null;
  try {
    const all = await loadAllBalances();
    balances = [...all.entries()].filter(([, b]) => b.due > 0).sort((a, b) => b[1].due - a[1].due).map(([id, b]) => ({ operator_id: id, due: b.due }));
  } catch (error) {
    logError("Work queue check failed", { check: "payouts", error: error instanceof Error ? error.message : String(error) });
  }
  add({ key: "payouts", title: "", tone: "review", href: "/admin/payouts", action: "Open payouts" }, balances, (r) => ({
    label: operatorName(r.operator_id),
    detail: `MWK ${Number(r.due).toLocaleString("en-US")} due`,
    href: `/admin/operators/${r.operator_id}#earnings`,
  }));

  // Coming up.
  add({ key: "expiring-documents", title: "", tone: "info", href: "/admin/operators", action: "Open operators" }, docsExpiring, (r) => {
    const expires = String(r.expires_at ?? "").slice(0, 10);
    return {
      label: `${operatorName(r.operator_id)}: ${String(r.document_type ?? "document").replace(/_/g, " ")}`,
      detail: expires < today ? `expired ${shortDate(expires)}` : `expires ${shortDate(expires)}`,
      href: `/admin/operators/${r.operator_id}#documents`,
    };
  });
  add({ key: "route-requests", title: "", tone: "info", href: "/admin/business-configuration/routes-and-fares", action: "Open route requests" }, routeRequests, (r) => ({
    label: `${r.origin ?? "?"} to ${r.destination ?? "?"}`,
    detail: r.travel_date ? `for ${shortDate(String(r.travel_date))}` : undefined,
    href: "/admin/business-configuration/routes-and-fares",
  }));

  const titles: Record<string, (n: number) => string> = {
    "customer-requests": (n) => `${plural(n, "customer request")} waiting for a call back`,
    "website-chat": (n) => `${plural(n, "customer")} waiting on live chat`,
    whatsapp: (n) => `${plural(n, "customer")} waiting on WhatsApp`,
    "operator-messages": (n) => `${plural(n, "operator")} waiting for a reply`,
    "unpaid-soon": (n) => `${plural(n, "booking")} travelling in the next 2 days with no payment`,
    incidents: (n) => `${plural(n, "open incident")}`,
    "route-reviews": (n) => `${plural(n, "route or fare change", "routes or fare changes")} to review`,
    applications: (n) => `${plural(n, "operator application")} to review`,
    services: (n) => `${plural(n, "service request")} to review`,
    vehicles: (n) => `${plural(n, "bus", "buses")} waiting for approval`,
    media: (n) => `${plural(n, "photo or logo", "photos and logos")} to check`,
    drivers: (n) => `${plural(n, "driver")} to verify`,
    documents: (n) => `${plural(n, "document")} to check`,
    "ambassador-applications": (n) => `${plural(n, "ambassador application")} to review`,
    payouts: (n) => `${plural(n, "operator")} to pay`,
    "expiring-documents": (n) => `${plural(n, "document")} expiring within 30 days`,
    "route-requests": (n) => `${plural(n, "route request")} from customers`,
  };
  const things: Record<string, string> = {
    "customer-requests": "customer requests", "website-chat": "live chat", whatsapp: "WhatsApp", "operator-messages": "operator messages", "unpaid-soon": "unpaid bookings",
    incidents: "incidents", "route-reviews": "route reviews", applications: "operator applications", services: "service requests",
    vehicles: "buses", media: "photos and logos", drivers: "drivers", documents: "documents",
    "ambassador-applications": "ambassador applications", payouts: "payouts", "expiring-documents": "expiring documents", "route-requests": "route requests",
  };
  for (const group of groups) {
    group.title = group.failed ? `Couldn't check ${things[group.key]}` : titles[group.key](group.count);
  }

  // Figures: real companies only.
  const firstDay = addDays(today, -13);
  const [recent, upcoming, fees] = await Promise.all([
    rows("summary bookings", supabaseAdmin.from("bookings").select("seats, booking_fee_status, created_at, status, operator_id, is_test").gte("created_at", `${firstDay}T00:00:00`).limit(3000)),
    rows("summary trips", supabaseAdmin.from("route_departures").select("id, capacity, route:routes(operator_id)").eq("status", "published").gte("travel_date", today).lte("travel_date", in7).limit(2000)),
    rows("summary fees", supabaseAdmin.from("bookings").select("booking_fee_amount, operator_id, is_test").eq("booking_fee_status", "paid").gte("booking_fee_paid_at", weekAgo).limit(2000)),
  ]);
  const counted = (b: Record<string, unknown>) => real(b) && b.is_test !== true;
  const live = (recent ?? []).filter((b) => counted(b) && b.status !== "Cancelled" && b.status !== "Expired");
  const week = live.filter((b) => String(b.created_at) >= weekAgo.slice(0, 19));
  const tripIds = (upcoming ?? []).filter((t) => real((t.route ?? {}) as Record<string, unknown>)).map((t) => String(t.id));
  let seatsSoldNextWeek = 0;
  if (tripIds.length) {
    const { data: sold } = await supabaseAdmin.from("bookings").select("seats, status").in("departure_id", tripIds.slice(0, 500));
    seatsSoldNextWeek = ((sold ?? []) as Rows).filter((b) => b.status !== "Cancelled" && b.status !== "Expired").reduce((a, b) => a + (Number(b.seats) || 1), 0);
  }
  const seatCount = (list: Rows) => list.reduce((a, b) => a + (Number(b.seats) || 1), 0);
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(firstDay, i);
    // Expired and cancelled ones stay in: they were asked for, and not paid.
    const that = (recent ?? []).filter((b) => counted(b) && String(b.created_at).slice(0, 10) === date);
    const paid = seatCount(that.filter((b) => b.booking_fee_status === "paid"));
    return { date, paid, unpaid: seatCount(that) - paid };
  });

  return {
    groups,
    summary: {
      bookingsWeek: week.length,
      seatsWeek: seatCount(week),
      feesWeek: (fees ?? []).filter(counted).reduce((a, b) => a + (Number(b.booking_fee_amount) || 0), 0),
      tripsNextWeek: tripIds.length,
      seatsSoldNextWeek,
    },
    days,
    checkedAt: now.toISOString(),
  };
}
