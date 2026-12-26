import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { formatDuration, type ParsedRoute } from "@/lib/routeStops";
import type { SegmentStop } from "@/lib/routeSegments";

// Reading and writing an operator's own routes with their boarding stops.
// Shared by the operator routes API and the admin review API.

export const ROUTE_COLUMNS =
  "id, origin_district, destination_district, fare, status, review_status, review_note, submitted_at, reviewed_at, pending_fare, pending_stops, arrival_minutes, operator_id, created_at";

export type PendingStops = Pick<ParsedRoute, "fare" | "arrivalMinutes" | "stops">;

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
  /** New stops, fare and arrival time for a live route, waiting for approval. */
  pending_stops: PendingStops | null;
  arrival_minutes: number | null;
  operator_id: string | null;
  created_at: string;
};

export type StopRow = {
  id: string;
  route_id: string;
  position: number;
  label: string;
  minutes_after_start: number;
  place?: string | null;
  fare_from_start?: number | null;
};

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
  stops: SegmentStop[];
  pendingStops: PendingStops | null;
};

/** One route's stops in order, in the shape lib/routeSegments.ts works with. */
export function toSegmentStops(rows: readonly StopRow[], routeId: string): SegmentStop[] {
  return rows
    .filter((row) => row.route_id === routeId)
    .sort((a, b) => a.position - b.position)
    .map((row) => ({
      id: row.id,
      label: row.label,
      minutesAfterStart: row.minutes_after_start,
      place: row.place ?? null,
      fareFromStart: row.fare_from_start ?? null,
    }));
}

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
    stops: toSegmentStops(stops, row.id),
    pendingStops: row.pending_stops ?? null,
  };
}

export async function loadStops(routeIds: string[]): Promise<StopRow[]> {
  if (!routeIds.length) return [];
  const { data } = await supabaseAdmin
    .from("route_stops")
    .select("id, route_id, position, label, minutes_after_start, place, fare_from_start")
    .in("route_id", routeIds);
  return (data ?? []) as StopRow[];
}

/**
 * Replaces a route's stops in one step. Stops that stay keep their id, so
 * bookings still point at them. `live` also puts an approved change on sale:
 * the fare, arrival time and stops change together, or not at all.
 */
export async function replaceStops(routeId: string, stops: ParsedRoute["stops"], live?: { fare: number; arrivalMinutes: number }): Promise<string | null> {
  const { error } = await supabaseAdmin.rpc("save_route_stops", {
    p_route_id: routeId,
    p_stops: stops,
    ...(live ? { p_fare: live.fare, p_arrival_minutes: live.arrivalMinutes } : {}),
  });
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
