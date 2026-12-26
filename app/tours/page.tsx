import type { Metadata } from "next";
import VisitorOfferCard from "../components/services/VisitorOfferCard";
import ServiceDesk from "../components/services/ServiceDesk";
import { NextSteps, ServiceQuestions, ServiceSection } from "../components/services/ServicePage";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { getUsdExchangeRate, listVisitorTransfers, type VisitorTransferOffer } from "@/lib/visitorTransfers";

export const metadata: Metadata = {
  title: "Tours & Trips in Malawi — Lake Malawi, Liwonde, Mulanje",
  description:
    "Private trips to Lake Malawi, Liwonde, Majete, Zomba Plateau, Mulanje, Nkhata Bay and Nyika, with your own vehicle and driver. The price is for the whole vehicle.",
  alternates: { canonical: "/tours" },
};

// Rebuilt at most every 5 minutes, so partners' new trips and prices show
// up without a redeploy (vehicle photo links last an hour).
export const revalidate = 300;

async function loadTours(): Promise<{ offers: VisitorTransferOffer[]; usdRate: number | null }> {
  try {
    if (!(await isFeatureEnabled("taxi_enabled"))) return { offers: [], usdRate: null };
    const [offers, usdRate] = await Promise.all([listVisitorTransfers({ kind: "destination_trip" }), getUsdExchangeRate()]);
    return { offers: offers.filter((offer) => offer.tripKind === "destination_trip"), usdRate };
  } catch (error) {
    console.error("Failed to load tours for /tours", error);
    return { offers: [], usdRate: null };
  }
}

export default async function ToursPage() {
  const { offers, usdRate } = await loadTours();

  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight lg:pb-24">
      <ServiceDesk
        services={["tour"]}
        title="See Malawi"
        subtitle="Your own vehicle and driver, to the lake, the parks and the mountains."
        listed={
          offers.length > 0 ? (
            <ServiceSection id="trips" title="Trips you can book now" intro="Prices are for the whole vehicle.">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{offers.map((offer) => <VisitorOfferCard key={offer.id} offer={offer} usdRate={usdRate} />)}</div>
            </ServiceSection>
          ) : undefined
        }
        requestTitle="Somewhere else in mind?"
      />
      <div className="mx-auto mt-12 grid max-w-6xl gap-12 px-4 sm:px-8 lg:mt-20 lg:gap-20">
        <NextSteps steps={[["You choose", "Pick a place, a day and how many people are coming."], ["We call you", "We find a vehicle and a driver, and tell you the price for your group."], ["You go", "Your driver picks you up where you said."]]} />
        <ServiceQuestions ids={["tour-where", "service-price", "pay-how"]} />
      </div>
    </main>
  );
}
