import { NextResponse } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { listTaxiFares } from "@/lib/serviceListings";

// Public, unauthenticated — mirrors GET /api/routes, which the intercity
// trip search already relies on to browse bookable options before a
// customer signs in for anything. Returns every trip kind; city taxi lists
// filter with isCityTaxi (lib/serviceKinds.ts).
export async function GET() {
  try {
    return NextResponse.json({ success: true, taxiFares: await listTaxiFares() });
  } catch {
    return jsonError("Unable to load taxi fares", 500);
  }
}
