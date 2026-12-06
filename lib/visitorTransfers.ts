import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { signOperatorImages } from "@/lib/operatorMedia";
import { generateBookingId, generateTripId } from "@/lib/bookingUtils";
import { commissionSplit, placeByCode } from "@/lib/visitorPlaces";
import { UNPAID_HOLD_MINUTES, validateVisitorBooking } from "@/lib/visitorBooking";

// Visitor transfers, part 2: what visitors can book (airport pickups,
// drop-offs and tourist trips from approved partners) and creating the
// booking. Payment is the existing PayChangu fare flow, paid in full up
// front (bookings.payment_mode = 'full_upfront').

export const VISITOR_TRIP_KINDS = ["airport_pickup", "airport_dropoff", "destination_trip"] as const;

export type VisitorTransferOffer = {
  id: string;
  tripKind: string;
  from: string;
  to: string;
  fromCode: string | null;
  toCode: string | null;
  price: number;
  maxPassengers: number | null;
  maxBags: number | null;
  travelMinutes: number | null;
  description: string | null;
  operator: { name: string; logoUrl: string | null };
  vehicle: { name: string; photos: string[] } | null;
};

type FareRow = {
  id: string;
  trip_kind: string;
  origin_label: string;
  destination_label: string;
  origin_place_code: string | null;
  destination_place_code: string | null;
  fare: number;
  status: string;
  operator_id: string;
  vehicle_id: string | null;
  max_passengers: number | null;
  max_bags: number | null;
  travel_minutes: number | null;
  description: string | null;
  operator: { id: string; display_name: string; status: string; logo_path: string | null; commission_percent: number | string | null } | null;
  vehicle: { id: string; status: string; display_name: string | null; make: string | null; model: string | null } | null;
};

const FARE_SELECT =
  "id, trip_kind, origin_label, destination_label, origin_place_code, destination_place_code, fare, status, operator_id, vehicle_id, max_passengers, max_bags, travel_minutes, description, operator:operators(id, display_name, status, logo_path, commission_percent), vehicle:vehicles(id, status, display_name, make, model)";

// Bookable now: active trip, active operator with an approved taxi service,
// and a verified vehicle if one is attached.
function isBookable(row: FareRow, approvedOperators: Set<string>): boolean {
  if (row.status !== "active" || !(VISITOR_TRIP_KINDS as readonly string[]).includes(row.trip_kind)) return false;
  if (!row.operator || row.operator.status !== "active" || !approvedOperators.has(row.operator_id)) return false;
  if (row.vehicle_id && (!row.vehicle || row.vehicle.status !== "active")) return false;
  return Number(row.fare) > 0;
}

async function approvedTaxiOperators(operatorIds: string[]): Promise<Set<string>> {
  if (!operatorIds.length) return new Set();
  const { data } = await supabaseAdmin
    .from("service_approvals")
    .select("operator_id")
    .eq("service_type", "taxi")
    .eq("status", "approved")
    .in("operator_id", operatorIds);
  return new Set((data ?? []).map((row) => String(row.operator_id)));
}

export async function getUsdExchangeRate(): Promise<number | null> {
  const { data } = await supabaseAdmin
    .from("settings")
    .select("usd_exchange_rate")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const rate = Number(data?.usd_exchange_rate);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

export async function listVisitorTransfers(filter: { kind?: string; placeCode?: string } = {}): Promise<VisitorTransferOffer[]> {
  let query = supabaseAdmin.from("taxi_fares").select(FARE_SELECT).eq("status", "active").in("trip_kind", [...VISITOR_TRIP_KINDS]);
  if (filter.kind && (VISITOR_TRIP_KINDS as readonly string[]).includes(filter.kind)) query = query.eq("trip_kind", filter.kind);
  const { data, error } = await query.order("fare", { ascending: true }).limit(200);
  if (error) throw error;

  let rows = (data ?? []) as unknown as FareRow[];
  if (filter.placeCode) rows = rows.filter((row) => row.origin_place_code === filter.placeCode || row.destination_place_code === filter.placeCode);
  const approved = await approvedTaxiOperators([...new Set(rows.map((row) => row.operator_id))]);
  rows = rows.filter((row) => isBookable(row, approved));
  if (!rows.length) return [];

  const vehicleIds = [...new Set(rows.map((row) => row.vehicle_id).filter((id): id is string => Boolean(id)))];
  const { data: photos } = vehicleIds.length
    ? await supabaseAdmin
        .from("vehicle_photos")
        .select("vehicle_id, file_path, sort_order")
        .in("vehicle_id", vehicleIds)
        .eq("status", "approved")
        .order("sort_order", { ascending: true })
    : { data: [] as { vehicle_id: string; file_path: string }[] };
  const logoPaths = rows.map((row) => row.operator?.logo_path).filter((path): path is string => Boolean(path));
  const urls = await signOperatorImages([...new Set([...logoPaths, ...(photos ?? []).map((photo) => String(photo.file_path))])]);

  return rows.map((row) => ({
    id: row.id,
    tripKind: row.trip_kind,
    from: row.origin_label,
    to: row.destination_label,
    fromCode: row.origin_place_code,
    toCode: row.destination_place_code,
    price: Number(row.fare),
    maxPassengers: row.max_passengers,
    maxBags: row.max_bags,
    travelMinutes: row.travel_minutes,
    description: row.description,
    operator: {
      name: row.operator?.display_name ?? "Partner",
      logoUrl: row.operator?.logo_path ? urls.get(row.operator.logo_path) ?? null : null,
    },
    vehicle: row.vehicle
      ? {
          name: row.vehicle.display_name || [row.vehicle.make, row.vehicle.model].filter(Boolean).join(" ") || "Vehicle",
          photos: (photos ?? [])
            .filter((photo) => photo.vehicle_id === row.vehicle_id)
            .map((photo) => urls.get(String(photo.file_path)))
            .filter((url): url is string => Boolean(url)),
        }
      : null,
  }));
}

export async function getVisitorTransfer(id: string): Promise<VisitorTransferOffer | null> {
  const offers = await listVisitorTransfersByIds([id]);
  return offers[0] ?? null;
}

async function listVisitorTransfersByIds(ids: string[]): Promise<VisitorTransferOffer[]> {
  const all = await listVisitorTransfers();
  return all.filter((offer) => ids.includes(offer.id));
}

export type CreateVisitorBookingResult =
  | { ok: true; bookingId: string; email: string; price: number }
  | { ok: false; error: string; status: number };

export async function createVisitorTransferBooking(input: Record<string, unknown>): Promise<CreateVisitorBookingResult> {
  const transferId = typeof input.transferId === "string" ? input.transferId.trim() : "";
  if (!transferId) return { ok: false, error: "Choose a trip", status: 400 };

  const { data, error } = await supabaseAdmin.from("taxi_fares").select(FARE_SELECT).eq("id", transferId).maybeSingle();
  if (error) return { ok: false, error: "Unable to load this trip right now", status: 500 };
  const row = data as unknown as FareRow | null;
  const approved = row ? await approvedTaxiOperators([row.operator_id]) : new Set<string>();
  if (!row || !isBookable(row, approved)) return { ok: false, error: "This trip is no longer available", status: 409 };

  const price = Number(row.fare);
  const valid = validateVisitorBooking(input, {
    tripKind: row.trip_kind,
    maxPassengers: row.max_passengers,
    maxBags: row.max_bags,
    fare: price,
  });
  if (!valid.ok) return { ok: false, error: valid.error, status: 400 };
  const booking = valid.value;

  const commissionPercent = Number(row.operator?.commission_percent ?? 10);
  const { commission } = commissionSplit(price, commissionPercent);
  const bookingId = generateBookingId();
  const route = `${row.origin_label} - ${row.destination_label}`;
  const pickupPlace = placeByCode(row.origin_place_code);
  const pickup = [pickupPlace?.label ?? row.origin_label, booking.pickupDetails && row.trip_kind !== "airport_pickup" ? booking.pickupDetails : ""]
    .filter(Boolean)
    .join(" — ");

  const { error: insertError } = await supabaseAdmin.from("bookings").insert([
    {
      booking_id: bookingId,
      trip_id: generateTripId(route, booking.pickupDate),
      name: booking.name,
      phone: booking.phone,
      email: booking.email,
      student_id: "",
      destination: route,
      travel_date: booking.pickupDate,
      seats: booking.passengers,
      pickup,
      location: row.trip_kind === "airport_pickup" && booking.pickupDetails ? `Drop-off: ${booking.pickupDetails}` : "Visitor transfer",
      status: "Booked",
      payment_status: "Pending",
      booking_type: "Online",
      booking_source: "web",
      service_type: "taxi",
      operator_id: row.operator_id,
      taxi_fare_id: row.id,
      fare: price,
      booking_fee_amount: 0,
      booking_fee_status: "unpaid",
      fare_status: "unpaid",
      payment_mode: "full_upfront",
      booking_expires_at: new Date(Date.now() + UNPAID_HOLD_MINUTES * 60_000).toISOString(),
      partner_status: "pending",
      pickup_at: booking.pickupAt,
      flight_number: booking.flightNumber,
      bags: booking.bags,
      traveller_country: booking.country,
      traveller_notes: booking.notes,
      platform_commission_percent: commissionPercent,
      platform_commission_amount: commission,
      journey_origin: row.origin_label,
      journey_destination: row.destination_label,
      referral_status: "pending",
    },
  ]);
  if (insertError) {
    console.error("Visitor transfer booking insert failed", { code: insertError.code });
    return { ok: false, error: "Your booking couldn't be saved. Please try again.", status: 500 };
  }

  return { ok: true, bookingId, email: booking.email, price };
}
