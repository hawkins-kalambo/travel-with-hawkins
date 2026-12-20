import type { Metadata } from "next";
import VisitorOfferCard from "../components/services/VisitorOfferCard";
import { HowItWorks, RequestCard, ServiceHero, ServiceSection } from "../components/services/ServicePage";
import { IconCompass } from "../components/Icon";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { getUsdExchangeRate, listVisitorTransfers, type VisitorTransferOffer } from "@/lib/visitorTransfers";

export const metadata: Metadata = {
  title: "Tours & Trips in Malawi — Lake Malawi, Liwonde, Mulanje",
  description:
    "Private trips to Lake Malawi, Liwonde, Majete, Zomba Plateau, Mulanje, Nkhata Bay and Nyika with checked local drivers. Price for the whole vehicle.",
  alternates: { canonical: "/tours" },
};

// Rebuilt at most every 5 minutes, so partners' new trips and prices show
// up without a redeploy (vehicle photo links last an hour).
export const revalidate = 300;

const PLACES = ["Cape Maclear", "Senga Bay", "Liwonde National Park", "Majete", "Zomba Plateau", "Mount Mulanje", "Nkhata Bay", "Nyika Plateau"];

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
    <main className="min-h-screen bg-off-white pb-16 text-slate-900">
      <ServiceHero
        eyebrow="Tours"
        title="Trips to Malawi's lake, parks and mountains"
        intro="A private vehicle and a checked driver for your group, from your hotel to the places worth seeing."
        points={["Price for the whole vehicle", "Kwacha prices with a dollar estimate", "Pay by card or mobile money"]}
      />

      <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-8 sm:px-8">
        {offers.length > 0 ? (
          <ServiceSection id="trips" title="Trips you can book" intro="Listed by our partners.">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {offers.map((offer) => (
                <VisitorOfferCard key={offer.id} offer={offer} usdRate={usdRate} />
              ))}
            </div>
          </ServiceSection>
        ) : (
          <RequestCard
            icon={<IconCompass className="h-6 w-6" />}
            title="Plan a trip with us"
            text="Our partners are adding their trips. Tell us where you'd like to go, the dates and how many people, and we'll arrange a vehicle and driver."
            message="Hello Travel With Hawkins, I would like to plan a trip to "
            button="Plan a trip on WhatsApp"
          />
        )}

        <ServiceSection title="Popular places" intro="Ask us about any of these, or somewhere else you'd like to see.">
          <ul className="flex flex-wrap gap-2">
            {PLACES.map((place) => (
              <li key={place} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
                {place}
              </li>
            ))}
          </ul>
        </ServiceSection>

        {offers.length > 0 && (
          <RequestCard
            title="Somewhere else in mind?"
            text="Tell us where, when and how many people. We'll find a partner who can take you."
            message="Hello Travel With Hawkins, I would like to plan a trip to "
            button="Plan a trip on WhatsApp"
          />
        )}

        <HowItWorks
          steps={[
            ["Choose a trip", "Pick a trip, or tell us where you'd like to go."],
            ["Book and pay", "Add your pickup place and date, and pay online."],
            ["Travel", "Keep your booking ID handy. Our team is on WhatsApp if anything changes."],
          ]}
        />
      </div>
    </main>
  );
}
