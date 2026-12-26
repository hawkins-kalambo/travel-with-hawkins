import type { Metadata } from "next";
import { loadEarningTrips } from "@/lib/ambassadorTripsServer";
import ApplyForm from "./ApplyForm";

export const metadata: Metadata = {
  title: "Apply to Become an Ambassador",
  description: "Apply to join the Travel With Hawkins student ambassador programme in Malawi.",
  alternates: { canonical: "/apply" },
};
// What a booking earns is set by the team; the page picks up a change within the hour.
export const revalidate = 3600;

export default async function AmbassadorApplyPage() {
  const fixed = ((await loadEarningTrips()) ?? []).filter((trip) => trip.type === "fixed").map((trip) => trip.amount);
  return <ApplyForm earn={fixed.length ? { least: Math.min(...fixed), most: Math.max(...fixed) } : null} />;
}
