import type { Metadata } from "next";
import TaxiFaresClient from "./TaxiFaresClient";
import VisitorOfferCard from "../components/services/VisitorOfferCard";
import ServiceDesk from "../components/services/ServiceDesk";
import { NextSteps, ServiceQuestions, ServiceSection } from "../components/services/ServicePage";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { isCityTaxi } from "@/lib/serviceKinds";
import { listTaxiFares, type TaxiFareListing } from "@/lib/serviceListings";
import { getUsdExchangeRate, listVisitorTransfers, type VisitorTransferOffer } from "@/lib/visitorTransfers";

export const metadata: Metadata = {
  title: "Airport Pickups & Taxis in Malawi",
  description:
    "Airport pickups and drop-offs at Kamuzu International (LLW), Chileka (BLZ) and Mzuzu (ZZU), and taxis in town. Tell us your trip and we call you with a driver and the price.",
  alternates: { canonical: "/airport-taxi" },
};

// Rebuilt at most every 5 minutes, so partners' new trips and prices show
// up without a redeploy (vehicle photo links last an hour).
export const revalidate = 300;

async function loadAirport(): Promise<{ offers: VisitorTransferOffer[]; usdRate: number | null }> {
  try {
    if (!(await isFeatureEnabled("taxi_enabled"))) return { offers: [], usdRate: null };
    const [offers, usdRate] = await Promise.all([listVisitorTransfers(), getUsdExchangeRate()]);
    return { offers: offers.filter((offer) => offer.tripKind === "airport_pickup" || offer.tripKind === "airport_dropoff"), usdRate };
  } catch (error) {
    console.error("Failed to load airport trips for /airport-taxi", error);
    return { offers: [], usdRate: null };
  }
}

async function loadTaxis(): Promise<TaxiFareListing[]> {
  try {
    return (await listTaxiFares()).filter(isCityTaxi);
  } catch (error) {
    console.error("Failed to load taxi fares for /airport-taxi", error);
    return [];
  }
}

export default async function AirportTaxiPage() {
  const [{ offers, usdRate }, taxis] = await Promise.all([loadAirport(), loadTaxis()]);
  const pickups = offers.filter((offer) => offer.tripKind === "airport_pickup");
  const dropoffs = offers.filter((offer) => offer.tripKind === "airport_dropoff");

  const anything = pickups.length + dropoffs.length + taxis.length > 0;
  const cards = (list: VisitorTransferOffer[]) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((offer) => <VisitorOfferCard key={offer.id} offer={offer} usdRate={usdRate} />)}</div>;

  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight lg:pb-24">
      <ServiceDesk
        services={["airport_pickup", "airport_dropoff", "taxi"]}
        title="Airport and taxi"
        subtitle="A driver for your flight, or a ride across town."
        listed={
          anything ? (
            <>
              {pickups.length > 0 && <ServiceSection id="pickups" title="From the airport" intro="Your driver meets you at arrivals. Prices are for the whole vehicle.">{cards(pickups)}</ServiceSection>}
              {dropoffs.length > 0 && <ServiceSection id="dropoffs" title="To the airport" intro="From your hotel or home, in good time for your flight.">{cards(dropoffs)}</ServiceSection>}
              {taxis.length > 0 && <ServiceSection id="taxi" title="Taxi trips" intro="Fixed fares, agreed before you ride."><TaxiFaresClient fares={taxis} /></ServiceSection>}
            </>
          ) : undefined
        }
        requestTitle="Going somewhere else?"
      />
      <div className="mx-auto mt-12 grid max-w-6xl gap-12 px-4 sm:px-8 lg:mt-20 lg:gap-20">
        <NextSteps steps={[["You ask", "Tell us your flight, or where to pick you up."], ["We call you", "We find a driver and tell you the price. You pay nothing before you agree."], ["Your driver comes", "At the airport, look for the sign with your name."]]} />
        <ServiceQuestions ids={["airports", "late-flight", "service-price", "really-you"]} />
      </div>
    </main>
  );
}
