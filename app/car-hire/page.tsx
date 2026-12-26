import type { Metadata } from "next";
import CarHireClient from "./CarHireClient";
import ServiceDesk from "../components/services/ServiceDesk";
import { NextSteps, ServiceQuestions, ServiceSection } from "../components/services/ServicePage";
import { listCarHireListings, type CarHireListing } from "@/lib/serviceListings";

export const metadata: Metadata = {
  title: "Car Hire in Malawi — With or Without a Driver",
  description:
    "Hire a car by the day in Malawi, with a driver or self-drive. Tell us the town and the days, and we call you with a car and the price.",
  alternates: { canonical: "/car-hire" },
};

// Rebuilt at most every 5 minutes, so partners' new cars and prices show up
// without a redeploy.
export const revalidate = 300;

async function loadListings(): Promise<CarHireListing[]> {
  try {
    return await listCarHireListings();
  } catch (error) {
    console.error("Failed to load car hire listings for /car-hire", error);
    return [];
  }
}

export default async function CarHirePage() {
  const listings = await loadListings();
  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight lg:pb-24">
      <ServiceDesk
        services={["car_hire"]}
        title="Hire a car"
        subtitle="With a driver, or drive yourself. For one day or many."
        listed={listings.length > 0 ? <ServiceSection title="Cars you can book now" intro="Prices are for one day."><CarHireClient listings={listings} /></ServiceSection> : undefined}
        requestTitle="Need another car?"
      />
      <div className="mx-auto mt-12 grid max-w-6xl gap-12 px-4 sm:px-8 lg:mt-20 lg:gap-20">
        <NextSteps steps={[["You ask", "Tell us the town, the days and who drives."], ["We call you", "We find a car and tell you the price. You pay nothing before you agree."], ["You drive off", "Collect the car, or meet your driver, on the first day."]]} />
        <ServiceQuestions ids={["service-price", "car-driver", "really-you"]} />
      </div>
    </main>
  );
}
