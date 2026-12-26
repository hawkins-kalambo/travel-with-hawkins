import type { Metadata } from "next";
import JourneyBand from "../components/booking/JourneyBand";
import HelpDesk from "./HelpDesk";

export const metadata: Metadata = {
  title: "Help Centre",
  description: "Answers about booking a bus, paying, refunds, tickets, car hire, airport pickups and tours in Malawi, and how to reach Travel with Hawkins.",
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight lg:pb-24">
      <JourneyBand title="How can we help?" subtitle="Find an answer, or talk to us" />
      <HelpDesk />
    </main>
  );
}
