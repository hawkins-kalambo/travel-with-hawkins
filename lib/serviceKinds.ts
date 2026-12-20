// Pure helpers about service listings, safe to import in browser code.

/**
 * Airport and tourist trips live in the taxi_fares table too, but are booked
 * through the Visit Malawi flow, so taxi lists show only ordinary city trips.
 */
export function isCityTaxi(fare: { tripKind?: string | null }): boolean {
  return (fare.tripKind ?? "city") === "city";
}
