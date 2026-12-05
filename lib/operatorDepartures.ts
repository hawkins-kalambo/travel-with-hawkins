import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";

// The operator ownership boundary for a scheduled departure: a departure
// belongs to an operator through its route (route_departures.route_id ->
// routes.operator_id). Callers must answer "not_found" with a 404 (not a
// 403) so other operators' departure IDs can't be probed for existence.
// Used by D16 (boarding) and D17 (cancellations); D15's GET does the same
// check inline with a richer select.
export async function checkDepartureOwnership(
  departureId: string,
  operatorId: string
): Promise<"ok" | "not_found" | "error"> {
  const { data, error } = await supabaseAdmin
    .from("route_departures")
    .select("id, route:routes(operator_id)")
    .eq("id", departureId)
    .maybeSingle();
  if (error) return "error";
  const route = data?.route as unknown as { operator_id?: string | null } | null;
  if (!data || !route || route.operator_id !== operatorId) return "not_found";
  return "ok";
}
