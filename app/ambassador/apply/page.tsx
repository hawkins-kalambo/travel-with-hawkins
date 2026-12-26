import type { Metadata } from "next";
import { loadEarningTrips, loadPayPlan } from "@/lib/ambassadorTripsServer";
import ApplyPage from "./ApplyPage";

export const metadata: Metadata = {
  title: "Apply to Become an Ambassador",
  description: "Share your code on campus and earn when people travel. Apply to join the Travel with Hawkins student ambassadors in Malawi.",
  alternates: { canonical: "/apply" },
};
// Rates and pay days are set by the team. A change there refreshes this page at once.
export const revalidate = 3600;

export default async function AmbassadorApplyPage() {
  const [trips, pay] = await Promise.all([loadEarningTrips(), loadPayPlan()]);
  // A part of the fare can't be shown as one amount, so only fixed amounts are used here.
  return <ApplyPage trips={(trips ?? []).filter((trip) => trip.type === "fixed")} pay={pay} />;
}
