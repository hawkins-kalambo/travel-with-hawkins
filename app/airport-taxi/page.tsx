import type { Metadata } from "next";
import TaxiFaresClient from "./TaxiFaresClient";
import VisitorOfferCard from "../components/services/VisitorOfferCard";
import { HowItWorks, RequestCard, ServiceHero, ServiceSection } from "../components/services/ServicePage";
import { IconCar, IconPlane } from "../components/Icon";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { isCityTaxi } from "@/lib/serviceKinds";
import { listTaxiFares, type TaxiFareListing } from "@/lib/serviceListings";
import { getUsdExchangeRate, listVisitorTransfers, type VisitorTransferOffer } from "@/lib/visitorTransfers";

export const metadata: Metadata = {
  title: "Airport Pickups & Taxis in Malawi",
  description:
    "Airport pickups and drop-offs at Kamuzu International (LLW) and Chileka (BLZ), and fixed-fare taxi trips, with checked local drivers.",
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

  return (
    <main className="min-h-screen bg-off-white pb-16 text-slate-900">
      <ServiceHero
        eyebrow="Airport & taxi"
        title="Airport pickups and taxis you can book ahead"
        intro="A checked driver meets you at arrivals in Lilongwe or Blantyre, or takes you to your flight. Fixed taxi fares around town, agreed before you ride."
        points={["Kamuzu International (LLW) and Chileka (BLZ)", "Price for the whole vehicle", "Pay by card or mobile money"]}
      />

      <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-8 sm:px-8">
        {pickups.length > 0 && (
          <ServiceSection id="pickups" title="Airport pickups" intro="Your driver meets you at arrivals.">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pickups.map((offer) => (
                <VisitorOfferCard key={offer.id} offer={offer} usdRate={usdRate} />
              ))}
            </div>
          </ServiceSection>
        )}

        {dropoffs.length > 0 && (
          <ServiceSection id="dropoffs" title="Rides to the airport" intro="Pickup from your hotel or home, in good time for your flight.">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {dropoffs.map((offer) => (
                <VisitorOfferCard key={offer.id} offer={offer} usdRate={usdRate} />
              ))}
            </div>
          </ServiceSection>
        )}

        {offers.length === 0 && (
          <RequestCard
            icon={<IconPlane className="h-6 w-6" />}
            title="Need an airport pickup or drop-off?"
            text="Our partners are adding their airport trips. Send your flight number, date and where you're going, and we'll arrange a trusted driver."
            message="Hello Travel With Hawkins, I need an airport pickup. My flight number is "
            button="Request an airport ride"
          />
        )}

        <ServiceSection id="taxi" title="Taxi trips" intro="Fixed fares, agreed before you ride.">
          {taxis.length > 0 ? (
            <TaxiFaresClient fares={taxis} />
          ) : (
            <RequestCard
              icon={<IconCar className="h-6 w-6" />}
              title="Need a taxi?"
              text="Tell us where you are, where you're going and when. We'll send a driver from one of our partners."
              message="Hello Travel With Hawkins, I need a taxi from "
              button="Request a taxi"
            />
          )}
        </ServiceSection>

        <HowItWorks
          steps={[
            ["Choose your trip", "Pick an airport ride or a taxi fare. Prices are for the whole vehicle."],
            ["Book and pay", "Add your flight or pickup details and pay online."],
            ["Travel", "Keep your booking ID handy. Our team is on WhatsApp if anything changes."],
          ]}
        />
      </div>
    </main>
  );
}
