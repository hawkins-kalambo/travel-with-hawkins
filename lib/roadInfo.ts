import { bookingTown, type MapTown } from "@/lib/malawiMap";
import { universityTown } from "@/lib/journeyScene";
import { operatorsLine, routeCardsFromRows, type RouteRowLike } from "@/lib/routeCards";
import { formatDuration } from "@/lib/routeStops";

// What the homepage map says about the road between two towns, from the routes
// that are really on sale.
export type RoadInfo = {
  kind: "bus" | "campus" | "none";
  text: string;
  fare: number | null;
  /** The places to search for, which can be a campus in one of the towns. */
  from: string;
  to: string;
};

type Row = RouteRowLike & { arrival_minutes?: unknown };

export function roadInfo(rows: Row[], a: MapTown, b: MapTown): RoadInfo {
  const from = bookingTown(a);
  const to = bookingTown(b);
  const cards = routeCardsFromRows(rows);

  const bus = cards.find((card) => !card.campus && card.from === from && card.to === to);
  if (bus) {
    const minutes = rows
      .filter((row) => row.status === "active" && row.origin_district === from && row.destination_district === to)
      .map((row) => Number(row.arrival_minutes))
      .filter((value) => value > 0);
    const length = minutes.length ? `, about ${formatDuration(Math.min(...minutes))}` : "";
    return { kind: "bus", text: `${operatorsLine(bus.operators)}${length}`, fare: bus.fare, from, to };
  }

  const campus = cards.find(
    (card) => card.campus && ((universityTown(card.from) === from && card.to === to) || (card.from === from && universityTown(card.to) === to))
  );
  if (campus) {
    const university = universityTown(campus.from) ? campus.from : campus.to;
    return { kind: "campus", text: `Campus trips with ${university.replace(/\s*\([^)]*\)$/, "")}`, fare: campus.fare, from: campus.from, to: campus.to };
  }

  return { kind: "none", text: "No bus company has posted this road yet.", fare: null, from, to };
}
