// Getting on and off along the way. An operator gives each stop a price from
// the start of the route; the price between two stops is the difference.
// Pure (no database, no network); tested in routeSegments.test.ts.

export type SegmentStop = {
  id: string;
  label: string;
  minutesAfterStart: number;
  /** The place travellers search; null on a stop that only names a spot. */
  place: string | null;
  /** MWK per seat from the start; null = the bus only picks people up here. */
  fareFromStart: number | null;
};

export type SegmentRoute = { origin: string; destination: string; fare: number | null; arrivalMinutes: number | null };

/** A place on the route where people can get on or off. */
export type RoutePoint = { stopId: string | null; place: string; label: string; minutes: number | null; fare: number };

export type Segment = {
  from: RoutePoint;
  to: RoutePoint;
  /** Per seat, in MWK. */
  fare: number;
  /** The whole route, start to end. */
  whole: boolean;
};

/** The start, every stop with a price, and the end, in order. */
export function routePoints(route: SegmentRoute, stops: readonly SegmentStop[]): RoutePoint[] {
  const [first, ...rest] = stops;
  const total = Number(route.fare) || 0;
  const points: RoutePoint[] = [
    { stopId: first?.id ?? null, place: route.origin, label: first?.label ?? route.origin, minutes: 0, fare: 0 },
  ];
  for (const stop of rest) {
    const fare = Number(stop.fareFromStart) || 0;
    // A price that no longer fits (the whole fare was lowered) is left out
    // rather than sold wrongly.
    if (!stop.place || fare <= points[points.length - 1].fare || fare >= total) continue;
    points.push({ stopId: stop.id, place: stop.place, label: stop.label, minutes: stop.minutesAfterStart, fare });
  }
  points.push({ stopId: null, place: route.destination, label: route.destination, minutes: route.arrivalMinutes, fare: total });
  return points;
}

function between(points: readonly RoutePoint[], a: number, b: number): Segment | null {
  if (a < 0 || b <= a) return null;
  const fare = points[b].fare - points[a].fare;
  const whole = a === 0 && b === points.length - 1;
  // Fare 0 is a route without a fare yet: only sold end to end, "fare on request".
  return fare > 0 || whole ? { from: points[a], to: points[b], fare, whole } : null;
}

/** The part of the route between two places, or null if the bus doesn't sell it. */
export function segmentBetween(points: readonly RoutePoint[], from: string, to: string): Segment | null {
  return between(points, points.findIndex((point) => point.place === from), points.findIndex((point) => point.place === to));
}

/**
 * The part of the route a booking asks for by its stops. No boarding stop
 * means the start and no drop-off means the end. Boarding at a stop without a
 * price costs the same as boarding at the priced place before it.
 */
export function segmentForStops(
  route: SegmentRoute,
  stops: readonly SegmentStop[],
  boardingStopId: string | null,
  dropoffStopId: string | null
): (Segment & { boarding: SegmentStop | null }) | null {
  const points = routePoints(route, stops);
  let boardingIndex = 0;
  let boarding: SegmentStop | null = stops[0] ?? null;
  if (boardingStopId) {
    const position = stops.findIndex((stop) => stop.id === boardingStopId);
    if (position < 0) return null;
    boarding = stops[position];
    const reached = stops.slice(0, position + 1).map((stop) => stop.id);
    boardingIndex = points.reduce((best, point, index) => (point.stopId && reached.includes(point.stopId) ? index : best), 0);
  }
  const dropoffIndex = dropoffStopId ? points.findIndex((point) => point.stopId === dropoffStopId) : points.length - 1;
  const segment = between(points, boardingIndex, dropoffIndex);
  return segment ? { ...segment, boarding } : null;
}

/** Where someone getting on at this point can wait: the point itself and any pick-up spots before the next priced stop. */
export function boardingChoices(points: readonly RoutePoint[], stops: readonly SegmentStop[], from: RoutePoint): SegmentStop[] {
  const start = stops.findIndex((stop) => stop.id === from.stopId);
  if (start < 0) return [];
  const priced = new Set(points.map((point) => point.stopId));
  const next = stops.findIndex((stop, index) => index > start && priced.has(stop.id));
  return stops.slice(start, next < 0 ? undefined : next);
}
