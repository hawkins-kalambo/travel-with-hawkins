// The homepage's "Pick your road" map: the outline of Malawi and the lake
// (Natural Earth, public domain) and every road in lib/malawiPlaces.ts. Drawn on
// a 300 x 715 grid. It is a picture, not directions.

import { findPlace, MALAWI_ROADS, placesAlong } from "@/lib/malawiPlaces";

export const MAP_WIDTH = 300;
export const MAP_HEIGHT = 715;

export const MALAWI_OUTLINE =
  "M207 206L177 207L176 221L172 230L154 259L154 263L166 307L171 349L171 364L179 379L198 381L218 398L250 437L256 448L285 483L286 504L290 505L279 530L284 552L279 609L271 615L257 617L255 620L249 616L243 617L233 629L234 637L231 640L230 647L222 653L226 661L230 663L235 668L238 681L235 683L234 690L238 693L237 696L237 704L236 706L231 707L216 705L216 702L214 698L214 695L220 691L221 689L221 680L219 678L211 678L202 671L201 668L197 666L187 652L180 649L169 632L162 631L160 629L156 622L158 610L149 600L144 597L143 595L144 586L153 581L158 573L159 567L159 558L172 542L171 520L174 513L171 507L170 496L167 488L168 482L167 477L160 470L155 461L153 460L139 464L132 465L127 469L115 468L105 473L98 469L95 471L94 479L92 479L87 471L74 459L66 445L61 439L60 430L53 426L47 418L35 429L33 425L33 420L29 418L28 414L24 409L14 405L14 402L19 399L15 393L7 391L6 388L7 386L11 386L19 382L19 377L24 375L26 371L30 358L35 353L32 345L36 327L30 321L30 314L37 300L40 297L42 299L46 297L50 301L57 293L66 293L75 286L76 282L81 277L81 275L75 273L69 275L66 274L61 262L57 257L57 251L62 236L61 231L63 224L61 208L54 206L56 201L55 192L56 191L58 193L59 188L61 187L69 170L62 158L60 147L56 146L55 144L56 143L60 142L63 138L73 138L79 134L81 129L94 117L93 111L90 109L82 96L82 86L77 81L62 71L62 66L67 56L65 50L60 47L54 40L54 34L50 29L44 28L42 34L38 30L34 31L33 29L34 20L29 18L28 12L29 10L33 9L44 19L50 21L53 19L61 19L74 31L77 31L84 28L92 30L99 27L115 39L119 34L120 28L118 24L124 18L130 21L151 40L152 44L165 60L170 69L169 73L174 91L172 102L175 108L174 113L175 117L177 117L181 125L179 129L182 133L180 134L179 147L175 156L177 164L185 173L187 178L189 180L187 182L190 186L193 185L200 189L207 200ZM184 245L187 246L190 248L187 255L183 256L181 255L180 252ZM172 243L175 242L178 244L179 246L176 251L170 246Z";
export const LAKE_OUTLINE =
  "M239 478L239 481L234 489L235 493L227 486L227 475L229 471L233 470ZM231 461L219 448L216 442L210 438L207 439L205 436L205 429L201 426L197 426L198 433L194 440L195 443L192 447L185 450L184 445L177 441L171 432L170 421L174 415L178 398L168 386L161 386L151 370L150 364L153 357L152 326L150 328L150 323L146 318L147 311L142 308L139 301L139 294L141 291L138 281L130 279L126 269L125 262L129 245L140 236L139 229L150 217L151 212L147 187L142 172L145 165L143 160L141 121L139 117L143 113L143 107L146 104L139 90L130 82L122 71L119 55L115 49L114 40L118 35L119 30L118 24L124 18L130 21L151 40L152 44L169 66L169 73L174 91L172 102L175 108L174 113L177 117L182 133L180 134L179 147L175 156L177 164L185 173L189 180L187 182L190 186L193 185L199 187L207 200L207 228L199 249L195 250L193 254L184 262L185 266L185 281L183 283L195 309L189 328L194 342L192 363L198 369L198 397L202 400L212 400L216 402L220 411L222 422L226 429L226 434L236 455L234 460Z";
/** The country and the lake together, for the shadow under the map. */
export const LAND_AND_LAKE_OUTLINE =
  "M92 29L100 27L115 39L118 34L119 28L118 24L119 22L124 17L127 19L151 39L152 44L169 65L170 70L169 73L174 91L173 102L175 108L174 113L176 117L178 117L181 125L180 129L182 132L181 134L180 147L175 156L177 164L186 173L187 177L189 180L188 182L190 185L193 184L199 187L207 201L207 228L201 245L199 249L195 251L194 254L184 262L186 266L184 273L185 281L183 283L195 309L192 317L189 328L195 342L193 347L194 356L193 363L199 369L198 381L218 398L251 437L257 448L285 483L286 504L290 505L279 530L284 552L280 609L271 615L257 618L256 621L249 616L243 618L233 629L234 637L232 640L231 647L222 653L226 661L230 662L235 668L238 681L236 683L235 690L238 693L236 707L222 707L216 705L213 698L214 695L220 691L221 689L220 680L211 678L202 672L201 669L197 666L187 653L180 649L169 632L162 632L160 630L156 622L158 610L149 601L144 598L143 595L144 586L152 580L158 573L158 558L172 541L170 520L174 513L171 508L170 497L167 488L168 482L166 477L153 460L139 465L132 465L127 470L115 468L105 473L98 469L95 472L94 479L91 479L87 471L73 459L66 445L60 439L59 430L53 426L47 418L45 422L41 423L37 429L35 430L32 425L33 420L29 418L28 414L24 409L14 405L14 402L18 399L15 393L6 392L5 389L7 386L11 386L18 382L19 377L24 374L25 371L29 358L35 353L32 345L36 327L30 321L30 314L37 300L40 297L42 299L47 297L50 300L57 292L66 292L74 285L76 281L81 277L81 275L75 274L69 276L65 275L61 263L57 257L57 251L62 236L61 231L62 224L61 208L53 206L55 201L55 192L56 191L58 192L59 188L61 186L69 170L61 158L59 147L56 146L55 144L63 138L73 137L79 134L85 124L94 117L93 111L89 109L81 96L81 86L77 81L61 71L62 66L67 56L65 50L60 47L54 40L54 34L50 29L44 28L42 35L38 31L34 32L32 29L34 20L28 18L28 11L33 9L44 18L50 20L53 19L62 19L74 30L77 31L84 28Z";

type Point = readonly [number, number];

/** Where a place falls on the grid. */
function pointOf(name: string): Point {
  const place = findPlace(name);
  if (!place) throw new Error(`${name} is not in lib/malawiPlaces.ts`);
  return [116.9 + (place.at[1] - 33.93) * 87.1, 58.8 - (place.at[0] + 9.93) * 90];
}

// The towns you can tap: down the M1 on the left, the lakeshore and the south
// on the right.
export const MAP_TOWNS = ["Karonga", "Mzuzu", "Nkhata Bay", "Kasungu", "Nkhotakota", "Lilongwe", "Salima", "Mangochi", "Zomba", "Blantyre", "Nsanje"] as const;
export type MapTown = (typeof MAP_TOWNS)[number];

/** Towns whose name is written to the right of the dot. */
export const NAMED_ON_RIGHT: readonly MapTown[] = ["Nkhata Bay", "Nkhotakota", "Salima", "Mangochi", "Zomba"];

/** The place name bookings use for a town on the map. */
export function bookingTown(town: MapTown): string {
  return town === "Mzuzu" ? "Mzuzu City" : town;
}

/** The town on the map for a place name, or null if the map doesn't show it. */
export function mapTown(place: string): MapTown | null {
  const name = place.trim().toLowerCase().replace(/ city$/, "");
  return MAP_TOWNS.find((town) => town.toLowerCase() === name) ?? null;
}

export function townPosition(town: MapTown): { x: number; y: number } {
  const [x, y] = pointOf(bookingTown(town));
  return { x: (x / MAP_WIDTH) * 100, y: (y / MAP_HEIGHT) * 100 };
}

/** The places a bus passes between two towns on the map, both included. */
export function roadPoints(from: MapTown, to: MapTown): string[] {
  return placesAlong(bookingTown(from), bookingTown(to));
}

/** A smooth SVG path through the places. */
function smoothPath(names: readonly string[]): string {
  const points = names.map(pointOf);
  let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const before = points[Math.max(0, i - 1)];
    const start = points[i];
    const end = points[i + 1];
    const after = points[Math.min(points.length - 1, i + 2)];
    const numbers = [
      start[0] + (end[0] - before[0]) / 6, start[1] + (end[1] - before[1]) / 6,
      end[0] - (after[0] - start[0]) / 6, end[1] - (after[1] - start[1]) / 6,
      end[0], end[1],
    ];
    d += `C${numbers.map((n) => n.toFixed(1)).join(" ")}`;
  }
  return d;
}

export function roadPath(from: MapTown, to: MapTown): string {
  return smoothPath(roadPoints(from, to));
}

/** Every road on the map, drawn faintly under the chosen one. */
export const ALL_ROADS = MALAWI_ROADS.map((road) => smoothPath(road.places)).join("");

/** Where a place falls on the map's own grid, for drawings other than the homepage's. */
export const placeOnMap = (name: string): Point => pointOf(name);

export type FlowPiece = { seats: number; /** Start, two bends, end. */ curve: readonly [Point, Point, Point, Point] };

/**
 * How many seats travelled over each piece of road, for the board report's
 * cover. Seats from different trips add up where they share a road. The names
 * are the ones bookings use; a pair no road joins is left out.
 */
export function seatsOnRoads(trips: readonly { from: string; to: string; seats: number }[]): { pieces: FlowPiece[]; ends: { name: string; at: Point }[] } {
  const pieces = new Map<string, { seats: number; curve: FlowPiece["curve"] }>();
  const ends = new Map<string, Point>();
  for (const trip of trips) {
    const names = placesAlong(trip.from, trip.to);
    if (names.length < 2) continue;
    // Always follow a road in the same direction, so shared pieces have the same bends.
    if (pointOf(names[0])[1] > pointOf(names[names.length - 1])[1]) names.reverse();
    const points = names.map(pointOf);
    for (const end of [trip.from, trip.to]) ends.set(end, pointOf(end));
    for (let i = 0; i < points.length - 1; i += 1) {
      const key = `${names[i]}|${names[i + 1]}`;
      const known = pieces.get(key);
      if (known) {
        known.seats += trip.seats;
        continue;
      }
      const [before, start, end, after] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
      pieces.set(key, {
        seats: trip.seats,
        curve: [start, [start[0] + (end[0] - before[0]) / 6, start[1] + (end[1] - before[1]) / 6], [end[0] - (after[0] - start[0]) / 6, end[1] - (after[1] - start[1]) / 6], end],
      });
    }
  }
  return { pieces: [...pieces.values()], ends: [...ends].map(([name, at]) => ({ name, at })) };
}
