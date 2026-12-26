// The places a bus can stop at in Malawi: the cities, every district boma and
// the main trading centres, with the roads that join them.
//
// Names were checked against the Roads Authority's list of main (M) and
// secondary (S) roads, the post office list, the list of health centres and
// news reports.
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
  Chitipa: [["Chitipa", -9.7, 33.27], ["Kameme", -9.57, 33.08], ["Kapoka", -9.8, 33.5], ["Misuku", -9.68, 33.53], ["Wenya", -10.1, 33.57], ["Nthalire", -10.33, 33.63]],
  Karonga: [
    ["Karonga", -9.93, 33.93, ["Kalonga"]], ["Songwe Border", -9.58, 33.77, ["Songwe", "Kasumulu"]], ["Kaporo", -9.74, 33.88], ["Ngara", -10.21, 34.08],
    ["Nyungwe", -10.28, 34.12], ["Uliwa", -10.4, 34.2, ["Wuliwa"]], ["Chilumba", -10.45, 34.24],
  ],
  Rumphi: [
    ["Rumphi", -11.02, 33.86, ["Rumpi"]], ["Chitimba", -10.58, 34.17], ["Livingstonia", -10.61, 34.11, ["Khondowe"]], ["Chiweta", -10.69, 34.18], ["Phwezi", -10.9, 33.98],
    ["Bolero", -10.97, 33.73], ["Katowo", -10.83, 33.55, ["Hewe", "Katumbi"]],
  ],
  Mzimba: [
    ["Mzuzu City", -11.46, 34.02, ["Mzuzu"]], ["Mzimba", -11.9, 33.6], ["Bwengu", -11.06, 33.91], ["Enukweni", -11.2, 33.9], ["Ekwendeni", -11.37, 33.88], ["Chikangawa", -11.85, 33.8],
    ["Mzimba Turn-off", -11.98, 33.72, ["Mtangatanga"]], ["Champhira", -12.2, 33.63], ["Jenda", -12.36, 33.57], ["Embangweni", -12.17, 33.37, ["Loudon"]], ["Edingeni", -12.0, 33.42],
    ["Mzalangwe", -11.72, 33.65], ["Kafukule", -11.57, 33.73], ["Euthini", -11.53, 33.42], ["Mbalachanda", -11.42, 33.5], ["Mpherembe", -11.28, 33.6, ["Mperembe"]],
  ],
  "Nkhata Bay": [["Nkhata Bay", -11.61, 34.29, ["Nkhatabay", "Nkhata"]], ["Mpamba", -11.56, 34.2], ["Chintheche", -11.83, 34.17, ["Chinteche"]], ["Kande", -11.95, 34.13]],
  Likoma: [["Likoma", -12.07, 34.73]],
  Kasungu: [
    ["Kasungu", -13.03, 33.48], ["Nkhamenya", -12.52, 33.55, ["Khamenya"]], ["Kaluluma", -12.6, 33.52], ["Chatoloma", -12.78, 33.48], ["Chinkhoma", -13.18, 33.55],
    ["Mtunthama", -13.05, 33.63], ["Wimbe", -12.98, 33.7], ["Chamama", -12.93, 33.78], ["Santhe", -13.47, 33.35],
  ],
  Nkhotakota: [
    ["Nkhotakota", -12.93, 34.29, ["Kotakota", "Nkhota Kota"]], ["Dwambazi", -12.27, 34.05], ["Dwangwa", -12.52, 34.13], ["Nkhunga", -12.6, 34.17], ["Liwaladzi", -12.72, 34.2],
    ["Sani", -13.02, 34.3], ["Mkaika", -13.12, 34.3], ["Benga", -13.33, 34.27], ["Mwansambo", -13.31, 34.12],
  ],
  Ntchisi: [["Ntchisi", -13.37, 34.0, ["Nchisi"]], ["Malomo", -13.15, 33.85]],
  Dowa: [["Dowa", -13.65, 33.94], ["Madisi", -13.42, 33.6], ["Mponela", -13.53, 33.74, ["Ponela"]], ["Mtengowanthenga", -13.71, 33.81, ["Mtengo wa Nthenga"]], ["Mvera", -13.72, 34.12], ["Chezi", -13.79, 34.0], ["Bowe", -13.2, 33.8]],
  Salima: [["Salima", -13.78, 34.46], ["Kaphatenga", -13.73, 34.4], ["Chinguluwe", -13.7, 34.25], ["Khombedza", -13.58, 34.3], ["Senga Bay", -13.73, 34.62, ["Senga"]], ["Chipoka", -13.99, 34.52]],
  Lilongwe: [
    ["Lilongwe", -13.97, 33.79], ["Lumbadzi", -13.78, 33.79], ["Kanengo", -13.89, 33.78], ["Nathenje", -14.1, 33.92], ["Likuni", -14.02, 33.7], ["Mitundu", -14.23, 33.77], ["Nkhoma", -14.05, 34.1],
    ["Namitete", -13.98, 33.35], ["Nsalu", -13.93, 33.45, ["Nsaru"]], ["Kabudula", -13.67, 33.42], ["Nambuma", -13.72, 33.58],
  ],
  Mchinji: [["Mchinji", -13.8, 32.88], ["Kamwendo", -13.88, 33.08], ["Kapiri", -13.66, 33.2], ["Mkanda", -13.51, 32.96]],
  Dedza: [
    ["Dedza", -14.38, 34.33, ["Deza"]], ["Linthipe", -14.21, 34.1], ["Chimbiya", -14.29, 34.2], ["Bembeke Turn-off", -14.35, 34.4, ["Bembeke"]], ["Lobi", -14.38, 34.05], ["Mayani", -14.17, 34.28], ["Thete", -14.12, 34.02],
    ["Mua", -14.27, 34.52], ["Mtakataka", -14.32, 34.53], ["Golomoti", -14.43, 34.6],
  ],
  Ntcheu: [
    ["Ntcheu", -14.82, 34.64, ["Cheo", "Ncheu"]], ["Masasa", -14.45, 34.43], ["Lizulu", -14.52, 34.47], ["Tsangano Turn-off", -14.68, 34.56, ["Biriwiri", "Tsangano"]], ["Kampepuza", -14.89, 34.68], ["Nsipe", -14.95, 34.74], ["Manjawira", -15.0, 34.8],
    ["Senzani", -15.05, 34.83], ["Kasinje", -14.6, 34.72], ["Sharpevale", -14.7, 34.76, ["Sharpe Vale", "Sharpevaley"]], ["Bilira", -14.8, 34.83],
  ],
  Balaka: [["Balaka", -14.98, 34.96], ["Chingeni", -15.1, 34.86], ["Phalula", -15.22, 34.89], ["Ulongwe", -14.87, 35.18]],
  Mangochi: [
    ["Mangochi", -14.48, 35.26, ["Mangoche"]], ["Monkey Bay", -14.08, 34.92], ["Cape Maclear", -14.02, 34.84, ["Chembe"]], ["Nankumba", -14.3, 34.85], ["Malindi", -14.37, 35.24], ["Lungwena", -14.2, 35.22], ["Makanjira", -13.71, 35.04, ["Makanjila"]],
    ["Namwera", -14.36, 35.48], ["Chiponde", -14.4, 35.63],
  ],
  Machinga: [["Machinga", -15.17, 35.3], ["Liwonde", -15.07, 35.22], ["Nsanama", -14.97, 35.52], ["Ntaja", -14.87, 35.53], ["Nayuchi", -14.83, 35.8]],
  Zomba: [
    ["Zomba", -15.39, 35.32], ["Malosa", -15.23, 35.33], ["Domasi", -15.28, 35.38], ["Songani", -15.32, 35.38], ["Thondwe", -15.47, 35.25], ["Chingale", -15.35, 35.2], ["Jali", -15.48, 35.47],
    ["Mayaka", -15.58, 35.45],
  ],
  Chiradzulu: [["Chiradzulu", -15.68, 35.14], ["Namadzi", -15.54, 35.19], ["Njuli", -15.7, 35.12]],
  Blantyre: [["Blantyre", -15.79, 35.0, ["Blantire"]], ["Limbe", -15.81, 35.06], ["Lunzu", -15.66, 35.01], ["Lirangwe", -15.54, 34.98, ["Lilangwe"]], ["Mdeka", -15.45, 34.93], ["Chileka", -15.68, 34.96]],
  Neno: [["Neno", -15.4, 34.65], ["Zalewa", -15.34, 34.89, ["Zaleya", "Sarewa"]], ["Lisungwi", -15.4, 34.78]],
  Mwanza: [["Mwanza", -15.6, 34.52], ["Kunenekude", -15.52, 34.65]],
  Phalombe: [["Phalombe", -15.81, 35.65], ["Misewu Folo", -15.68, 35.5, ["Misewufolo"]], ["Migowi", -15.72, 35.6]],
  Mulanje: [["Mulanje", -16.03, 35.52], ["Chonde", -16.02, 35.4], ["Chitakale", -16.02, 35.48], ["Nkando", -15.93, 35.36], ["Muloza", -16.06, 35.75]],
  Thyolo: [["Thyolo", -16.07, 35.14, ["Cholo"]], ["Bvumbwe", -15.92, 35.07], ["Luchenza", -16.01, 35.31], ["Mikolongwe", -15.87, 35.22], ["Thekerani", -16.28, 35.2]],
  Chikwawa: [["Chikwawa", -16.03, 34.8, ["Chikhwawa"]], ["Thabwa", -15.97, 34.87], ["Nchalo", -16.27, 34.92], ["Ngabu", -16.46, 34.9], ["Livunzu", -16.08, 34.9]],
  Nsanje: [["Nsanje", -16.92, 35.26], ["Bangula", -16.58, 35.12], ["Tengani", -16.73, 35.2], ["Marka", -17.1, 35.28], ["Fatima", -16.47, 35.15], ["Makhanga", -16.52, 35.2]],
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
const SLOWER: Record<string, number> = { m1: 1, m3: 1, m8: 1, m2: 1, m12: 1, m14: 1, m26: 1, m22: 1, m6: 1, m5: 1.1, m18: 1.2, m10: 1.1, "monkey-bay": 1.1, s144: 1.2 };
const SMALL_ROAD = 1.7;

/** The main roads, each with its stops in order. */
export const MALAWI_ROADS: readonly MalawiRoad[] = [
  {
    id: "m1",
    name: "M1, Songwe border to Nsanje",
    places: [
      "Songwe Border", "Kaporo", "Karonga", "Ngara", "Nyungwe", "Uliwa", "Chilumba", "Chitimba", "Chiweta", "Phwezi", "Bwengu", "Enukweni", "Ekwendeni", "Mzuzu City", "Chikangawa",
      "Mzimba Turn-off", "Champhira", "Jenda", "Nkhamenya", "Kaluluma", "Chatoloma", "Kasungu", "Chinkhoma", "Madisi", "Mponela", "Mtengowanthenga", "Lumbadzi", "Kanengo", "Lilongwe",
      "Nathenje", "Linthipe", "Chimbiya", "Dedza", "Bembeke Turn-off", "Masasa", "Lizulu", "Tsangano Turn-off", "Ntcheu", "Kampepuza", "Nsipe", "Manjawira", "Senzani", "Chingeni", "Phalula", "Zalewa",
      "Mdeka", "Lirangwe", "Lunzu", "Blantyre", "Thabwa", "Chikwawa", "Nchalo", "Ngabu", "Bangula", "Tengani", "Nsanje", "Marka",
    ],
  },
  {
    id: "m5",
    name: "Lakeshore road (M5), Mzuzu to Balaka",
    places: [
      "Mzuzu City", "Mpamba", "Nkhata Bay", "Chintheche", "Kande", "Dwambazi", "Dwangwa", "Nkhunga", "Liwaladzi", "Nkhotakota", "Sani", "Mkaika", "Benga", "Khombedza", "Kaphatenga", "Salima", "Chipoka", "Mua", "Mtakataka",
      "Golomoti", "Kasinje", "Sharpevale", "Bilira", "Balaka",
    ],
  },
  { id: "m3", name: "Blantyre to Zomba, Mangochi and Chiponde (M3)", places: ["Blantyre", "Limbe", "Njuli", "Namadzi", "Thondwe", "Zomba", "Songani", "Domasi", "Malosa", "Machinga", "Liwonde", "Ulongwe", "Mangochi", "Namwera", "Chiponde"] },
  { id: "m8", name: "Zalewa road to Zomba (M8)", places: ["Chingeni", "Balaka", "Liwonde"] },
  { id: "s127", name: "Masasa to Golomoti", places: ["Masasa", "Golomoti"] },
  { id: "m10", name: "Golomoti to Monkey Bay", places: ["Golomoti", "Nankumba", "Monkey Bay"] },
  { id: "monkey-bay", name: "Mangochi to Cape Maclear", places: ["Mangochi", "Nankumba", "Monkey Bay", "Cape Maclear"] },
  { id: "s129", name: "Mangochi to Makanjira", places: ["Mangochi", "Malindi", "Lungwena", "Makanjira"] },
  { id: "s131", name: "Liwonde to Nayuchi", places: ["Liwonde", "Nsanama", "Ntaja", "Nayuchi"] },
  { id: "m2", name: "Blantyre to Thyolo, Mulanje and Muloza (M2)", places: ["Limbe", "Bvumbwe", "Thyolo", "Luchenza", "Chonde", "Chitakale", "Mulanje", "Muloza"] },
  { id: "m4", name: "Midima road (M4)", places: ["Limbe", "Mikolongwe", "Nkando", "Chitakale"] },
  { id: "s144", name: "Zomba to Phalombe and Mulanje", places: ["Zomba", "Jali", "Mayaka", "Misewu Folo", "Migowi", "Phalombe", "Chitakale"] },
  { id: "chiradzulu", name: "Njuli to Chiradzulu", places: ["Njuli", "Chiradzulu"] },
  { id: "s139", name: "Lirangwe to Chingale and Machinga", places: ["Lirangwe", "Chingale", "Machinga"] },
  { id: "s151", name: "Thyolo to Bangula", places: ["Thyolo", "Thekerani", "Makhanga", "Bangula"] },
  { id: "s152", name: "Thabwa to Fatima", places: ["Thabwa", "Livunzu", "Fatima", "Makhanga"] },
  { id: "m6", name: "Zalewa to Mwanza (M6)", places: ["Zalewa", "Kunenekude", "Mwanza"] },
  { id: "neno", name: "Zalewa to Neno", places: ["Zalewa", "Lisungwi", "Neno"] },
  { id: "chileka", name: "Blantyre to Chileka", places: ["Blantyre", "Chileka"] },
  { id: "m12", name: "Lilongwe to Mchinji (M12)", places: ["Lilongwe", "Namitete", "Kamwendo", "Mchinji"] },
  { id: "m14", name: "Lilongwe to Salima (M14)", places: ["Kanengo", "Chezi", "Mvera", "Chinguluwe", "Kaphatenga", "Salima", "Senga Bay"] },
  { id: "m18", name: "Mchinji to Kasungu and Nkhotakota (M18)", places: ["Kamwendo", "Kapiri", "Santhe", "Kasungu", "Mtunthama", "Wimbe", "Chamama", "Nkhotakota"] },
  { id: "m7", name: "Dowa, Ntchisi and Mwansambo road", places: ["Mtengowanthenga", "Dowa", "Ntchisi", "Mwansambo", "Benga"] },
  { id: "malomo", name: "Ntchisi to Malomo", places: ["Ntchisi", "Malomo", "Bowe", "Mponela"] },
  { id: "lilongwe-west", name: "Lilongwe to Nambuma, Kabudula and Santhe", places: ["Lilongwe", "Nambuma", "Kabudula", "Santhe"] },
  { id: "nsalu", name: "Lilongwe to Nsalu", places: ["Lilongwe", "Likuni", "Nsalu"] },
  { id: "mitundu", name: "Lilongwe to Mitundu", places: ["Lilongwe", "Mitundu"] },
  { id: "nkhoma", name: "Nathenje to Nkhoma", places: ["Nathenje", "Nkhoma"] },
  { id: "lobi", name: "Linthipe to Lobi", places: ["Linthipe", "Lobi"] },
  { id: "thete", name: "Linthipe to Thete", places: ["Linthipe", "Thete"] },
  { id: "mayani", name: "Dedza to Mayani", places: ["Dedza", "Mayani"] },
  { id: "s134", name: "Ntcheu to Kasinje", places: ["Ntcheu", "Kasinje"] },
  { id: "mkanda", name: "Mchinji to Mkanda", places: ["Mchinji", "Mkanda"] },
  { id: "m22", name: "Mzimba turn-off to Mzimba (M22)", places: ["Mzimba Turn-off", "Mzimba"] },
  { id: "m9", name: "Jenda to Embangweni, Edingeni and Mzimba", places: ["Jenda", "Embangweni", "Edingeni", "Mzimba"] },
  { id: "old-m1", name: "Old M1, Mzimba to Mzuzu", places: ["Mzimba", "Mzalangwe", "Kafukule", "Mzuzu City"] },
  { id: "mzimba-west", name: "Mzimba to Euthini and Mpherembe", places: ["Mzimba", "Euthini", "Mbalachanda", "Mpherembe"] },
  { id: "livingstonia", name: "Chitimba to Livingstonia", places: ["Chitimba", "Livingstonia"] },
  { id: "m24", name: "Rumphi to Nthalire and Chitipa (M24)", places: ["Bwengu", "Rumphi", "Bolero", "Katowo", "Nthalire", "Wenya", "Chitipa"] },
  { id: "m26", name: "Karonga to Chitipa (M26)", places: ["Karonga", "Kapoka", "Chitipa"] },
  { id: "misuku", name: "Kapoka to Misuku", places: ["Kapoka", "Misuku"] },
  { id: "kameme", name: "Chitipa to Kameme", places: ["Chitipa", "Kameme"] },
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
