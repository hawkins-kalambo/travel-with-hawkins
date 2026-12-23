// Turns active `routes` rows into the cards shown on the homepage's Popular
// Routes and the /routes page. Several operators can run the same towns
// (2026_12_07_routes_per_operator.sql), so cards are grouped by From -> To
// and show the lowest fare ("from MWK ...") and every operator's name.
// Pure — no React or Supabase — so it can be tested directly.

export type RouteRowLike = {
  id?: unknown;
  origin_district?: unknown;
  destination_district?: unknown;
  direction?: unknown;
  route_type?: unknown;
  fare?: unknown;
  is_popular?: unknown;
  popular_order?: unknown;
  status?: unknown;
  university?: { name?: unknown; short_code?: unknown; status?: unknown } | null;
  operator?: { display_name?: unknown; status?: unknown } | null;
};

export type RouteCard = {
  key: string;
  // Full place names, as the search and booking forms expect them.
  from: string;
  to: string;
  // Short names for the card (university short code, e.g. MZUNI).
  fromLabel: string;
  toLabel: string;
  fare: number | null;
  operators: string[];
  campus: boolean;
  order: number;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function endsOf(row: RouteRowLike): { from: string; to: string; fromLabel: string; toLabel: string; campus: boolean } | null {
  const origin = text(row.origin_district);
  if (!origin) return null;
  if (row.direction === "general" || row.route_type === "general") {
    const destination = text(row.destination_district);
    return destination ? { from: origin, to: destination, fromLabel: origin, toLabel: destination, campus: false } : null;
  }
  const university = text(row.university?.name);
  if (!university) return null;
  const short = text(row.university?.short_code) || university;
  return row.direction === "from_university"
    ? { from: university, to: origin, fromLabel: short, toLabel: origin, campus: true }
    : { from: origin, to: university, fromLabel: origin, toLabel: short, campus: true };
}

export function routeCardsFromRows(rows: RouteRowLike[], options: { popularOnly?: boolean } = {}): RouteCard[] {
  const cards = new Map<string, RouteCard>();
  for (const row of rows) {
    if (row.status !== undefined && row.status !== "active") continue;
    if (row.operator && row.operator.status !== undefined && row.operator.status !== "active") continue;
    if (row.university && row.university.status !== undefined && row.university.status !== "active") continue;
    if (options.popularOnly && row.is_popular !== true) continue;
    const ends = endsOf(row);
    if (!ends) continue;

    const key = `${ends.from.toLowerCase()}→${ends.to.toLowerCase()}`;
    const fare = Number(row.fare);
    const priced = Number.isFinite(fare) && fare > 0 ? fare : null;
    const order = Number.isFinite(Number(row.popular_order)) && row.popular_order !== null ? Number(row.popular_order) : 9999;
    const operator = text(row.operator?.display_name);

    const existing = cards.get(key);
    if (!existing) {
      cards.set(key, { key, ...ends, fare: priced, operators: operator ? [operator] : [], order });
      continue;
    }
    if (priced !== null && (existing.fare === null || priced < existing.fare)) existing.fare = priced;
    if (operator && !existing.operators.includes(operator)) existing.operators.push(operator);
    existing.order = Math.min(existing.order, order);
  }
  return [...cards.values()].sort((a, b) => a.order - b.order || `${a.fromLabel}${a.toLabel}`.localeCompare(`${b.fromLabel}${b.toLabel}`));
}

// "Sososo Coaches", "Sososo Coaches & AXA", "3 bus companies".
export function operatorsLine(operators: string[]): string {
  if (operators.length === 0) return "Bookable online";
  if (operators.length === 1) return operators[0];
  if (operators.length === 2) return `${operators[0]} & ${operators[1]}`;
  return `${operators.length} bus companies`;
}

// Photos we have for the original Mzuzu routes; other routes get a plain
// branded tile.
const MZUZU_PHOTOS: Record<string, string> = {
  lilongwe: "/images/routes/mzuzu-lilongwe.jpg",
  blantyre: "/images/routes/mzuzu-blantyre.jpg",
  zomba: "/images/routes/mzuzu-zomba.jpeg",
  kasungu: "/images/routes/mzuzu-kasungu.jpg",
  karonga: "/images/routes/mzuzu-karonga.jpg",
};

export function routePhoto(card: Pick<RouteCard, "from" | "to">): string | null {
  const isMzuzu = (place: string) => /mzuzu|mzuni/i.test(place);
  const other = isMzuzu(card.from) ? card.to : isMzuzu(card.to) ? card.from : "";
  return MZUZU_PHOTOS[other.toLowerCase()] ?? null;
}

// Shown on /routes while no route is on sale.
const MZUNI = "Mzuzu University (MZUNI)";
export const FALLBACK_ROUTE_CARDS: RouteCard[] = [
  { town: "Lilongwe", fare: 70000 },
  { town: "Blantyre", fare: 120000 },
  { town: "Zomba", fare: 110000 },
  { town: "Kasungu", fare: 60000 },
  { town: "Karonga", fare: 45000 },
].map((route, index) => ({
  key: `fallback-${route.town}`,
  from: route.town,
  to: MZUNI,
  fromLabel: route.town,
  toLabel: "MZUNI",
  fare: route.fare,
  operators: [],
  campus: true,
  order: index,
}));
