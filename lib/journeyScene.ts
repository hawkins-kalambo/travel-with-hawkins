// What the moving scene at the top of the homepage shows: the time of day in
// Malawi, and a backdrop for the place the traveller is going to.

export const SKIES = ["morning", "day", "sunset", "night"] as const;
export type Sky = (typeof SKIES)[number];

/** The sky over Malawi (UTC+2 all year) at a moment. */
export function skyAt(now: Date): Sky {
  const hour = (now.getUTCHours() + 2) % 24;
  if (hour >= 5 && hour < 9) return "morning";
  if (hour >= 9 && hour < 16) return "day";
  if (hour >= 16 && hour < 19) return "sunset";
  return "night";
}

export function nextSky(sky: string | undefined): Sky {
  return SKIES[(SKIES.indexOf(sky as Sky) + 1) % SKIES.length];
}

export type Backdrop = "lake" | "lilongwe" | "blantyre" | "plateau" | "pines";

const BACKDROPS: Record<string, Backdrop> = {
  lilongwe: "lilongwe",
  blantyre: "blantyre",
  zomba: "plateau",
  mulanje: "plateau",
  phalombe: "plateau",
  thyolo: "plateau",
  dedza: "plateau",
  ntcheu: "plateau",
  mzuzu: "pines",
  mzimba: "pines",
  rumphi: "pines",
  chitipa: "pines",
};

// The town each university is in, so its scene and its nearest bus town match.
const UNIVERSITY_TOWNS: Record<string, string> = {
  MZUNI: "Mzuzu City",
  LUANAR: "Lilongwe",
  KUHES: "Blantyre",
  MUBAS: "Blantyre",
  MUST: "Thyolo",
  UNIMA: "Zomba",
};

/** "MZUNI" from "Mzuzu University (MZUNI)", or null for a town. */
export function universityCode(place: string): string | null {
  return place.match(/\(([A-Za-z]+)\)\s*$/)?.[1] ?? null;
}

export function universityTown(place: string): string | null {
  const code = universityCode(place)?.toUpperCase();
  return code ? UNIVERSITY_TOWNS[code] ?? null : null;
}

/** The backdrop and road sign for where the traveller is going. */
export function sceneFor(place: string): { backdrop: Backdrop; sign: string } {
  if (!place) return { backdrop: "lake", sign: "Karonga" };
  const town = (universityTown(place) ?? place).toLowerCase().replace(/ city$/, "");
  return { backdrop: BACKDROPS[town] ?? "lake", sign: universityCode(place) ?? place.replace(/ City$/, "") };
}
