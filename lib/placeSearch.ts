import { findPlace, MALAWI_PLACES } from "@/lib/malawiPlaces";
import { universityCode } from "@/lib/journeyScene";

// Suggestions for the From and To boxes. Travellers type part of a name, a
// university's short name, or something close ("Deza", "Blantire"), and pick
// from the towns, trading centres and universities we can book.

export type PlaceOption = { value: string; label: string; kind: "town" | "university"; /** The district, for a trading centre. */ detail?: string };

const POPULAR = ["Lilongwe", "Blantyre", "Mzuzu City", "Zomba", "Karonga", "Kasungu"];

function clean(text: string): string {
  return text.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
}

export function placeLabel(value: string): string {
  return value === "Mzuzu City" ? "Mzuzu" : value;
}

function allPlaces(universities: readonly string[]): PlaceOption[] {
  const rest = MALAWI_PLACES.filter((place) => !POPULAR.includes(place.name)).sort(
    // District towns before trading centres, each in alphabetical order.
    (a, b) => Number(a.kind === "centre") - Number(b.kind === "centre") || a.name.localeCompare(b.name)
  );
  return [
    ...POPULAR.map((town): PlaceOption => ({ value: town, label: placeLabel(town), kind: "town" })),
    ...rest.map((place): PlaceOption => ({ value: place.name, label: placeLabel(place.name), kind: "town", ...(place.kind === "centre" ? { detail: place.district } : {}) })),
    ...universities.map((name): PlaceOption => ({ value: name, label: name, kind: "university" })),
  ];
}

/** The other names a place goes by, ready to compare with what was typed. */
function otherNames(place: PlaceOption): string[] {
  return (findPlace(place.value)?.also ?? []).map(clean);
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
    const others = otherNames(place);
    if (name === wanted || clean(place.label) === wanted || code === wanted || others.includes(wanted)) return [{ place, rank: 0 }];
    if (name.startsWith(wanted) || (code && code.startsWith(wanted))) return [{ place, rank: 1 }];
    if (name.split(" ").some((word) => word.startsWith(wanted)) || others.some((other) => other.startsWith(wanted))) return [{ place, rank: 2 }];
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
  const places = allPlaces(universities);
  const match =
    places.find((place) => clean(place.value) === wanted || clean(place.label) === wanted || universityCode(place.value)?.toLowerCase() === wanted) ??
    places.find((place) => otherNames(place).includes(wanted));
  return match?.value ?? null;
}
