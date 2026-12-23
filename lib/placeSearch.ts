import { MALAWI_TOWNS } from "@/lib/tripSearchData";
import { universityCode } from "@/lib/journeyScene";

// Suggestions for the From and To boxes. Travellers type part of a name, a
// university's short name, or something close ("Deza", "Blantire"), and pick
// from the towns and universities we can book.

export type PlaceOption = { value: string; label: string; kind: "town" | "university" };

const POPULAR = ["Lilongwe", "Blantyre", "Mzuzu City", "Zomba", "Karonga", "Kasungu"];

function clean(text: string): string {
  return text.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
}

export function placeLabel(value: string): string {
  return value === "Mzuzu City" ? "Mzuzu" : value;
}

function allPlaces(universities: readonly string[]): PlaceOption[] {
  const rest = MALAWI_TOWNS.filter((town) => !POPULAR.includes(town));
  return [
    ...[...POPULAR, ...rest].map((town): PlaceOption => ({ value: town, label: placeLabel(town), kind: "town" })),
    ...universities.map((name): PlaceOption => ({ value: name, label: name, kind: "university" })),
  ];
}

/** Letters to add, drop or change to turn one word into the other. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

/** Places matching what was typed, best first; everything when nothing is typed. */
export function searchPlaces(query: string, universities: readonly string[], exclude = ""): PlaceOption[] {
  const places = allPlaces(universities).filter((place) => place.value !== exclude);
  const wanted = clean(query);
  if (!wanted) return places;

  const ranked = places.flatMap((place) => {
    const name = clean(place.value);
    const code = universityCode(place.value)?.toLowerCase() ?? "";
    if (name === wanted || clean(place.label) === wanted || code === wanted) return [{ place, rank: 0 }];
    if (name.startsWith(wanted) || (code && code.startsWith(wanted))) return [{ place, rank: 1 }];
    if (name.split(" ").some((word) => word.startsWith(wanted))) return [{ place, rank: 2 }];
    if (wanted.length >= 3 && name.includes(wanted)) return [{ place, rank: 3 }];
    return [];
  });
  if (ranked.length) return ranked.sort((a, b) => a.rank - b.rank).map((entry) => entry.place);

  // Nothing matches as typed: offer the closest spellings.
  if (wanted.length < 3) return [];
  const slack = wanted.length <= 5 ? 2 : 3;
  return places
    .filter((place) => place.kind === "town")
    .map((place) => ({ place, distance: editDistance(wanted, clean(place.label)) }))
    .filter((entry) => entry.distance <= slack)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3)
    .map((entry) => entry.place);
}

/** The place typed in full, or null: "mzuzu" and "MZUNI" both resolve. */
export function exactPlace(query: string, universities: readonly string[]): string | null {
  const wanted = clean(query);
  if (!wanted) return null;
  const match = allPlaces(universities).find(
    (place) => clean(place.value) === wanted || clean(place.label) === wanted || universityCode(place.value)?.toLowerCase() === wanted
  );
  return match?.value ?? null;
}
