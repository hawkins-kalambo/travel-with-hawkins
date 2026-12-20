import type { Metadata } from "next";
import CarHireClient from "./CarHireClient";
import CarRequestForm from "../components/services/CarRequestForm";
import { HowItWorks, ServiceHero, ServiceSection } from "../components/services/ServicePage";
import { listCarHireListings, type CarHireListing } from "@/lib/serviceListings";

export const metadata: Metadata = {
  title: "Car Hire in Malawi — With or Without a Driver",
  description:
    "Hire a car by the day in Malawi, with a driver or self-drive, from checked local partners. Pay with Airtel Money, TNM Mpamba or card.",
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
    <main className="min-h-screen bg-off-white pb-16 text-slate-900">
      <ServiceHero
        eyebrow="Car hire"
        title="Hire a car, with or without a driver"
        intro="Cars by the day from checked partners across Malawi. Choose a driver for long trips and town errands, or drive yourself."
        points={["Prices per day in kwacha", "Airtel Money, TNM Mpamba or card", "Help on WhatsApp"]}
      />

      <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-8 sm:px-8">
        {listings.length > 0 ? (
          <ServiceSection title="Available cars" intro="Listed by our partners. Prices are per day.">
            <CarHireClient listings={listings} />
          </ServiceSection>
        ) : (
          <ServiceSection title="Request a car" intro="Our partners are adding their cars. Tell us what you need and we'll find one for you.">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <CarRequestForm />
            </div>
          </ServiceSection>
        )}

        {listings.length > 0 && (
          <ServiceSection title="Can't find the right car?" intro="Tell us the town, how many days and whether you need a driver.">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <CarRequestForm />
            </div>
          </ServiceSection>
        )}

        <HowItWorks
          steps={[
            ["Choose a car", "Pick a car with a driver or self-drive, and the days you need it."],
            ["Book and pay", "Add your details and pay the booking fee by mobile money or card."],
            ["Get your car", "Keep your booking ID handy. Our team is on WhatsApp if anything changes."],
          ]}
        />
      </div>
    </main>
  );
}
