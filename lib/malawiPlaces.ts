// The places a bus can stop at in Malawi: the cities, every district boma, and
// the familiar trading centres and turn-offs on the main (M) roads. Places on
// smaller roads are left out on purpose; add one here when buses serve it.
//
// The order along each road was checked on the map in December 2026, against
// the health facility list and the Roads Authority's list of main roads.
// Positions are close enough to draw a map and find what is along the way;
// they are not for navigation.

export type PlaceKind = "city" | "boma" | "centre";

export type MalawiPlace = {
  /** The name bookings use. */
  name: string;
  district: string;
  kind: PlaceKind;
  /** Latitude and longitude. */
  at: readonly [number, number];
  /** Other names and spellings travellers type. */
  also?: readonly string[];
};

type Row = readonly [name: string, lat: number, lon: number, also?: readonly string[]];

const CITIES = ["Lilongwe", "Blantyre", "Mzuzu City", "Zomba"];

// By district; the district's own boma comes first where it has the same name.
const BY_DISTRICT: Record<string, readonly Row[]> = {
  Chitipa: [["Chitipa", -9.7, 33.27]],
  Karonga: [
    ["Karonga", -9.94, 33.92, ["Kalonga"]], ["Songwe Border", -9.59, 33.78, ["Songwe", "Kasumulu"]], ["Kaporo", -9.77, 33.88], ["Ngara", -10.23, 34.1],
    ["Nyungwe", -10.29, 34.11], ["Uliwa", -10.45, 34.21, ["Wuliwa"]], ["Chilumba", -10.44, 34.25],
  ],
  Rumphi: [["Rumphi", -11.02, 33.86, ["Rumpi"]], ["Chitimba", -10.6, 34.17], ["Chiweta", -10.7, 34.19], ["Phwezi", -10.89, 34.04]],
  Mzimba: [
    ["Mzuzu City", -11.46, 34.02, ["Mzuzu"]], ["Mzimba", -11.9, 33.59], ["Bwengu", -11.06, 33.92], ["Enukweni", -11.18, 33.89], ["Ekwendeni", -11.37, 33.88], ["Chikangawa", -11.84, 33.79],
    ["Mzimba Turn-off", -11.98, 33.72, ["Mtangatanga"]], ["Champhira", -12.33, 33.61], ["Jenda", -12.35, 33.55],
  ],
  "Nkhata Bay": [["Nkhata Bay", -11.61, 34.29, ["Nkhatabay", "Nkhata"]], ["Mpamba", -11.55, 34.2], ["Chintheche", -11.83, 34.17, ["Chinteche"]], ["Kande", -11.94, 34.11]],
  Likoma: [["Likoma", -12.07, 34.73]],
  Kasungu: [["Kasungu", -13.04, 33.48], ["Nkhamenya", -12.57, 33.5, ["Khamenya"]], ["Chatoloma", -12.7, 33.49], ["Chinkhoma", -13.23, 33.51], ["Santhe", -13.47, 33.39]],
  Nkhotakota: [["Nkhotakota", -12.92, 34.28, ["Kotakota", "Nkhota Kota"]], ["Dwangwa", -12.51, 34.11], ["Mkaika", -13.23, 34.3], ["Benga", -13.37, 34.27]],
  Ntchisi: [["Ntchisi", -13.36, 33.91, ["Nchisi"]]],
  Dowa: [["Dowa", -13.65, 33.94], ["Madisi", -13.41, 33.61], ["Mponela", -13.53, 33.74, ["Ponela"]], ["Mtengowanthenga", -13.67, 33.78, ["Mtengo wa Nthenga"]], ["Chezi", -13.72, 34.03], ["Mvera", -13.74, 34.13]],
  Salima: [["Salima", -13.78, 34.46], ["Kaphatenga", -13.76, 34.38], ["Chipoka", -13.99, 34.52]],
  Lilongwe: [["Lilongwe", -13.97, 33.79], ["Lumbadzi", -13.77, 33.8], ["Kanengo", -13.89, 33.79], ["Nathenje", -14.09, 33.91], ["Namitete", -14.02, 33.36]],
  Mchinji: [["Mchinji", -13.8, 32.89], ["Kamwendo", -13.83, 33.05]],
  Dedza: [["Dedza", -14.38, 34.33, ["Deza"]], ["Linthipe", -14.18, 34.13], ["Chimbiya", -14.29, 34.16], ["Mtakataka", -14.22, 34.51], ["Mua", -14.28, 34.51], ["Golomoti", -14.41, 34.6]],
  Ntcheu: [
    ["Ntcheu", -14.82, 34.64, ["Cheo", "Ncheu"]], ["Lizulu", -14.52, 34.46], ["Tsangano Turn-off", -14.77, 34.57, ["Biriwiri", "Tsangano"]], ["Kampepuza", -14.87, 34.73], ["Nsipe", -14.87, 34.75],
    ["Salima Turn-off", -14.92, 34.87], ["Manjawira", -15.0, 34.85], ["Senzani", -15.08, 34.86], ["Kasinje", -14.52, 34.68], ["Sharpevale", -14.61, 34.73, ["Sharpe Vale", "Sharpevaley"]],
  ],
  Balaka: [["Balaka", -14.98, 34.96], ["Chingeni", -14.95, 34.89], ["Phalula", -15.22, 34.89], ["Ulongwe", -14.84, 35.17]],
  Mangochi: [["Mangochi", -14.48, 35.26, ["Mangoche"]], ["Monkey Bay", -14.08, 34.91], ["Namwera", -14.36, 35.5], ["Chiponde", -14.37, 35.6]],
  Machinga: [["Machinga", -15.18, 35.3], ["Liwonde", -15.07, 35.23]],
  Zomba: [["Zomba", -15.39, 35.32], ["Malosa", -15.21, 35.35], ["Domasi", -15.28, 35.4], ["Songani", -15.32, 35.39], ["Thondwe", -15.49, 35.24]],
  Chiradzulu: [["Chiradzulu", -15.7, 35.18], ["Namadzi", -15.55, 35.19], ["Njuli", -15.71, 35.12]],
  Blantyre: [["Blantyre", -15.79, 35.0, ["Blantire"]], ["Limbe", -15.81, 35.06], ["Lunzu", -15.63, 35.02], ["Lirangwe", -15.53, 35.02, ["Lilangwe"]], ["Mdeka", -15.46, 34.94]],
  Neno: [["Neno", -15.4, 34.65], ["Zalewa", -15.34, 34.89, ["Zaleya", "Sarewa"]]],
  Mwanza: [["Mwanza", -15.6, 34.51]],
  Phalombe: [["Phalombe", -15.8, 35.65]],
  Mulanje: [["Mulanje", -16.03, 35.51], ["Chitakale", -16.03, 35.5], ["Muloza", -16.08, 35.74]],
  Thyolo: [["Thyolo", -16.07, 35.14, ["Cholo"]], ["Bvumbwe", -15.93, 35.08], ["Luchenza", -16.01, 35.31]],
  Chikwawa: [["Chikwawa", -16.04, 34.8, ["Chikhwawa"]], ["Thabwa", -16.04, 34.86], ["Nchalo", -16.26, 34.89], ["Ngabu", -16.46, 34.89]],
  Nsanje: [["Nsanje", -16.93, 35.26], ["Bangula", -16.57, 35.11], ["Marka", -17.12, 35.23]],
};

export const MALAWI_PLACES: readonly MalawiPlace[] = Object.entries(BY_DISTRICT).flatMap(([district, rows]) =>
  rows.map(([name, lat, lon, also]): MalawiPlace => ({
    name,
    district,
    kind: CITIES.includes(name) ? "city" : name === district ? "boma" : "centre",
    at: [lat, lon],
    ...(also ? { also } : {}),
  }))
);

const BY_NAME = new Map(MALAWI_PLACES.map((place) => [place.name, place]));

export function findPlace(name: string): MalawiPlace | null {
  return BY_NAME.get(name) ?? null;
}

export type MalawiRoad = { id: string; name: string; places: readonly string[] };

// How slow a road is next to the M1, so a long journey stays on the main roads
// as buses do. Roads not named here are smaller ones.
const SLOWER: Record<string, number> = { m1: 1, m2: 1, m3: 1, m6: 1, m8: 1, m12: 1, m14: 1, m22: 1, m24: 1, m26: 1, m5: 1.1, m10: 1.1, m18: 1.2, "m18-east": 1.5 };
const SMALL_ROAD = 1.7;

/** The main roads, each with its stops in order. */
export const MALAWI_ROADS: readonly MalawiRoad[] = [
  {
    id: "m1",
    name: "M1, Songwe border to Marka",
    places: [
      "Songwe Border", "Kaporo", "Karonga", "Ngara", "Nyungwe", "Uliwa", "Chitimba", "Chiweta", "Phwezi", "Bwengu", "Enukweni", "Ekwendeni", "Mzuzu City", "Chikangawa", "Mzimba Turn-off", "Champhira",
      "Jenda", "Nkhamenya", "Chatoloma", "Kasungu", "Chinkhoma", "Madisi", "Mponela", "Mtengowanthenga", "Lumbadzi", "Kanengo", "Lilongwe", "Nathenje", "Linthipe", "Chimbiya", "Dedza", "Lizulu",
      "Tsangano Turn-off", "Ntcheu", "Kampepuza", "Nsipe", "Salima Turn-off", "Chingeni", "Manjawira", "Senzani", "Phalula", "Zalewa", "Mdeka", "Lirangwe", "Lunzu", "Blantyre", "Thabwa", "Chikwawa",
      "Nchalo", "Ngabu", "Bangula", "Nsanje", "Marka",
    ],
  },
  {
    id: "m5",
    name: "M5, the lakeshore road",
    places: [
      "Mzuzu City", "Mpamba", "Nkhata Bay", "Chintheche", "Kande", "Dwangwa", "Nkhotakota", "Mkaika", "Benga", "Kaphatenga", "Salima", "Chipoka", "Mtakataka", "Mua", "Golomoti", "Kasinje", "Sharpevale",
      "Salima Turn-off",
    ],
  },
  { id: "m3", name: "M3, Blantyre to Zomba, Mangochi and Chiponde", places: ["Blantyre", "Limbe", "Njuli", "Namadzi", "Thondwe", "Zomba", "Songani", "Domasi", "Malosa", "Machinga", "Liwonde", "Ulongwe", "Mangochi", "Namwera", "Chiponde"] },
  { id: "m8", name: "M8, Chingeni to Liwonde", places: ["Chingeni", "Balaka", "Liwonde"] },
  { id: "m2", name: "M2, Blantyre to Mulanje and Muloza", places: ["Limbe", "Bvumbwe", "Thyolo", "Luchenza", "Chitakale", "Mulanje", "Muloza"] },
  { id: "m6", name: "M6, Zalewa to Mwanza", places: ["Zalewa", "Mwanza"] },
  { id: "m10", name: "M10, Golomoti to Monkey Bay and Mangochi", places: ["Golomoti", "Monkey Bay", "Mangochi"] },
  { id: "m12", name: "M12, Lilongwe to Mchinji", places: ["Lilongwe", "Namitete", "Kamwendo", "Mchinji"] },
  { id: "m14", name: "M14, Lilongwe to Salima", places: ["Kanengo", "Chezi", "Mvera", "Kaphatenga", "Salima"] },
  { id: "m18", name: "M18, Mchinji to Kasungu", places: ["Kamwendo", "Santhe", "Chinkhoma"] },
  { id: "m18-east", name: "M18, Kasungu to Nkhotakota", places: ["Kasungu", "Nkhotakota"] },
  { id: "m26", name: "M26, Karonga to Chitipa", places: ["Karonga", "Chitipa"] },
  // Short roads from a main road to a boma or town just off it.
  { id: "m24", name: "To Rumphi", places: ["Bwengu", "Rumphi"] },
  { id: "m22", name: "To Mzimba", places: ["Mzimba Turn-off", "Mzimba"] },
  { id: "chilumba", name: "To Chilumba", places: ["Uliwa", "Chilumba"] },
  { id: "dowa", name: "To Dowa and Ntchisi", places: ["Mtengowanthenga", "Dowa", "Ntchisi"] },
  { id: "neno", name: "To Neno", places: ["Zalewa", "Neno"] },
  { id: "chiradzulu", name: "To Chiradzulu", places: ["Njuli", "Chiradzulu"] },
  { id: "phalombe", name: "Zomba to Phalombe and Mulanje", places: ["Zomba", "Phalombe", "Chitakale"] },
];

/** Kilometres in a straight line, for choosing the quicker road. */
function kilometres(a: MalawiPlace, b: MalawiPlace): number {
  const y = (a.at[0] - b.at[0]) * 111;
  const x = (a.at[1] - b.at[1]) * 107;
  return Math.hypot(x, y);
}

const NEXT = new Map<string, Map<string, number>>();
for (const road of MALAWI_ROADS) {
  for (let i = 1; i < road.places.length; i += 1) {
    const a = BY_NAME.get(road.places[i - 1]);
    const b = BY_NAME.get(road.places[i]);
    if (!a || !b) continue;
    const length = kilometres(a, b) * (SLOWER[road.id] ?? SMALL_ROAD);
    NEXT.set(a.name, (NEXT.get(a.name) ?? new Map()).set(b.name, length));
    NEXT.set(b.name, (NEXT.get(b.name) ?? new Map()).set(a.name, length));
  }
}

/** Every place on the quickest road between two places, both included; empty if no road joins them. */
export function placesAlong(from: string, to: string): string[] {
  if (from === to || !NEXT.has(from) || !NEXT.has(to)) return [];
  const best = new Map<string, number>([[from, 0]]);
  const before = new Map<string, string>();
  const waiting = new Set([from]);
  while (waiting.size) {
    const here = [...waiting].reduce((a, b) => ((best.get(b) ?? 0) < (best.get(a) ?? 0) ? b : a));
    waiting.delete(here);
    if (here === to) break;
    for (const [place, length] of NEXT.get(here) ?? []) {
      const total = (best.get(here) ?? 0) + length;
      if (total < (best.get(place) ?? Infinity)) {
        best.set(place, total);
        before.set(place, here);
        waiting.add(place);
      }
    }
  }
  if (!before.has(to)) return [];
  const road = [to];
  while (road[0] !== from) road.unshift(before.get(road[0]) as string);
  return road;
}

/** How far along the road each place is, from 0 at the start to 1 at the end. */
export function sharesAlong(places: readonly string[]): number[] {
  const steps = places.map((name, index) => {
    const here = BY_NAME.get(name);
    const last = index > 0 ? BY_NAME.get(places[index - 1]) : null;
    return here && last ? kilometres(here, last) : 0;
  });
  const total = steps.reduce((sum, step) => sum + step, 0);
  let gone = 0;
  return steps.map((step) => {
    gone += step;
    return total > 0 ? gone / total : 0;
  });
}
