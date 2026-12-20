import { NextResponse } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { listCarHireListings } from "@/lib/serviceListings";

// Public, unauthenticated — mirrors GET /api/taxi-fares.
export async function GET() {
  try {
    return NextResponse.json({ success: true, carHireListings: await listCarHireListings() });
  } catch {
    return jsonError("Unable to load car hire listings", 500);
  }
}
