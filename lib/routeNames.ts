// What a route is called: "Lilongwe → Mzuzu University (MZUNI)". Student
// routes end at a university and have no destination town, so every list of
// trips names them here instead of printing an empty town.

export type NamedRoute = {
  origin_district?: string | null;
  destination_district?: string | null;
  direction?: string | null;
  university?: { name?: string | null } | { name?: string | null }[] | null;
};

export function routeEnds(route: NamedRoute): { from: string; to: string } {
  const university = Array.isArray(route.university) ? route.university[0] : route.university;
  const town = route.origin_district || "Start";
  const other = route.destination_district || university?.name || "Destination";
  return route.direction === "from_university" ? { from: other, to: town } : { from: town, to: other };
}

export function routeLabel(route: NamedRoute): string {
  const { from, to } = routeEnds(route);
  return `${from} → ${to}`;
}
