// Bus features operators can tick, shown to travellers when they choose a
// bus. A fixed list (not free text) so they display consistently and can't
// carry arbitrary content.
export const VEHICLE_FEATURES = [
  { key: "ac", label: "Air conditioning" },
  { key: "wifi", label: "WiFi" },
  { key: "charging", label: "Phone charging" },
  { key: "reclining_seats", label: "Reclining seats" },
  { key: "luggage", label: "Large luggage space" },
  { key: "toilet", label: "Toilet" },
  { key: "tv", label: "TV / entertainment" },
] as const;

export type VehicleFeatureKey = (typeof VEHICLE_FEATURES)[number]["key"];

const KEYS = new Set<string>(VEHICLE_FEATURES.map((feature) => feature.key));

// Keeps only known keys, without duplicates; anything else is dropped.
export function parseVehicleFeatures(value: unknown): VehicleFeatureKey[] | null {
  if (!Array.isArray(value)) return null;
  const out: VehicleFeatureKey[] = [];
  for (const item of value) {
    if (typeof item === "string" && KEYS.has(item) && !out.includes(item as VehicleFeatureKey)) out.push(item as VehicleFeatureKey);
  }
  return out;
}

export function featureLabel(key: string): string {
  return VEHICLE_FEATURES.find((feature) => feature.key === key)?.label ?? key;
}

export const MAX_VEHICLE_PHOTOS = 3;
