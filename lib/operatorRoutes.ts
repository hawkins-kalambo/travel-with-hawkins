import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { formatDuration, type ParsedRoute } from "@/lib/routeStops";

// Reading and writing an operator's own routes with their boarding stops.
// Shared by the operator routes API and the admin review API.

export const ROUTE_COLUMNS =
  "id, origin_district, destination_district, fare, status, review_status, review_note, submitted_at, reviewed_at, pending_fare, arrival_minutes, operator_id, created_at";

export type RouteRow = {
  id: string;
  origin_district: string;
  destination_district: string | null;
  fare: number | null;
  status: string;
  review_status: string;
  review_note: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  pending_fare: number | null;
  arrival_minutes: number | null;
  operator_id: string | null;
  created_at: string;
};

export type StopRow = { id: string; route_id: string; position: number; label: string; minutes_after_start: number };

export type OperatorRoute = {
  id: string;
  origin: string;
  destination: string;
  fare: number | null;
  pendingFare: number | null;
  live: boolean;
  reviewStatus: string;
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  arrivalMinutes: number | null;
  stops: { id: string; label: string; minutesAfterStart: number }[];
};

export function toOperatorRoute(row: RouteRow, stops: StopRow[]): OperatorRoute {
  return {
    id: row.id,
    origin: row.origin_district,
    destination: row.destination_district ?? "",
    fare: row.fare,
    pendingFare: row.pending_fare,
    live: row.status === "active",
    reviewStatus: row.review_status,
    reviewNote: row.review_note,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    arrivalMinutes: row.arrival_minutes,
    stops: stops
      .filter((s) => s.route_id === row.id)
      .sort((a, b) => a.position - b.position)
      .map((s) => ({ id: s.id, label: s.label, minutesAfterStart: s.minutes_after_start })),
  };
}

export async function loadStops(routeIds: string[]): Promise<StopRow[]> {
  if (!routeIds.length) return [];
  const { data } = await supabaseAdmin
    .from("route_stops")
    .select("id, route_id, position, label, minutes_after_start")
    .in("route_id", routeIds);
  return (data ?? []) as StopRow[];
}

/** Replaces a route's stops. Only used before a route is approved, when no booking can point at them. */
export async function replaceStops(routeId: string, stops: ParsedRoute["stops"]): Promise<string | null> {
  const { error: deleteError } = await supabaseAdmin.from("route_stops").delete().eq("route_id", routeId);
  if (deleteError) return deleteError.message;
  const { error } = await supabaseAdmin.from("route_stops").insert(
    stops.map((stop, index) => ({
      route_id: routeId,
      position: index + 1,
      label: stop.label,
      minutes_after_start: stop.minutesAfterStart,
    }))
  );
  return error ? error.message : null;
}

export function routeFields(route: ParsedRoute) {
  return {
    origin_district: route.origin,
    destination_district: route.destination,
    fare: route.fare,
    arrival_minutes: route.arrivalMinutes,
    estimated_travel_time: formatDuration(route.arrivalMinutes),
  };
}
