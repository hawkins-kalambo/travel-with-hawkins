import type { Metadata } from "next";
import VisitorOfferCard from "../components/services/VisitorOfferCard";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import { getUsdExchangeRate, listVisitorTransfers, type VisitorTransferOffer } from "@/lib/visitorTransfers";
import { isFeatureEnabled } from "@/lib/featureFlags";

export const metadata: Metadata = {
  title: "Visit Malawi — Airport Pickups & Tourist Transfers",
  description:
    "Book airport pickups at Lilongwe (LLW) and Blantyre (BLZ) and private transfers to Lake Malawi, Liwonde, Mulanje and more, with trusted local drivers. Pay online by card.",
  alternates: { canonical: "/visit-malawi" },
};

// Rebuilt at most every 5 minutes, so partners' new trips and prices show
// up without a redeploy (vehicle photo links last an hour).
export const revalidate = 300;

async function loadOffers(): Promise<{ offers: VisitorTransferOffer[]; usdRate: number | null }> {
  try {
    if (!(await isFeatureEnabled("taxi_enabled"))) return { offers: [], usdRate: null };
    const [offers, usdRate] = await Promise.all([listVisitorTransfers(), getUsdExchangeRate()]);
    return { offers, usdRate };
  } catch (error) {
    console.error("Failed to load visitor transfers for /visit-malawi", error);
    return { offers: [], usdRate: null };
  }
}

function Section({ id, title, intro, offers, usdRate }: { id: string; title: string; intro: string; offers: VisitorTransferOffer[]; usdRate: number | null }) {
  if (!offers.length) return null;
  return (
    <section id={id} className="mt-12 scroll-mt-24">
      <h2 className="text-2xl font-black text-slate-900">{title}</h2>
      <p className="mt-1 text-slate-600">{intro}</p>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {offers.map((offer) => (
          <VisitorOfferCard key={offer.id} offer={offer} usdRate={usdRate} />
        ))}
      </div>
    </section>
  );
}

export default async function VisitMalawiPage() {
  const { offers, usdRate } = await loadOffers();
  const airport = offers.filter((offer) => offer.tripKind === "airport_pickup" || offer.tripKind === "airport_dropoff");
  const tours = offers.filter((offer) => offer.tripKind === "destination_trip");
  const whatsapp = buildWhatsAppLink("Hello Travel With Hawkins, I'm visiting Malawi and need transport.");

  return (
    <>
      <main className="min-h-screen bg-slate-50">
        <section className="bg-navy px-6 py-16 text-white">
          <div className="mx-auto max-w-5xl">
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-orange-300">Visit Malawi</p>
            <h1 className="mt-3 text-4xl font-black sm:text-5xl">Your ride is waiting when you land</h1>
            <p className="mt-4 max-w-2xl text-lg text-white/80">
              Airport pickups at Lilongwe and Blantyre, and private transfers to Lake Malawi, the national parks and the mountains — with trusted,
              verified local drivers. Book and pay online; we&apos;ll email your driver&apos;s name and phone number before you arrive.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#airport" className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-navy">
                Airport pickups
              </a>
              <a href="#tours" className="rounded-xl border border-white/40 px-5 py-3 text-sm font-bold text-white">
                Trips to tourist places
              </a>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-5xl px-6 pb-16">
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              ["Verified drivers", "Every vehicle and driver is checked by our team before they can take bookings."],
              ["Pay securely online", "Card or mobile money. Prices are for the whole vehicle, not per person."],
              ["Covered if plans change", "If a partner can't do your trip, we arrange another or refund you in full."],
            ].map(([title, text]) => (
              <div key={title} className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="font-bold text-slate-900">{title}</p>
                <p className="mt-1 text-sm text-slate-600">{text}</p>
              </div>
            ))}
          </div>

          <Section id="airport" title="Airport pickups & drop-offs" intro="Kamuzu International (LLW) and Chileka (BLZ)." offers={airport} usdRate={usdRate} />
          <Section
            id="tours"
            title="Trips to tourist places"
            intro="Cape Maclear, Liwonde, Majete, Zomba Plateau, Mulanje, Nkhata Bay, Nyika and more."
            offers={tours}
            usdRate={usdRate}
          />

          {!offers.length && (
            <div id="airport" className="mt-12 rounded-2xl border border-slate-200 bg-white p-8 text-center">
              <p className="text-lg font-bold text-slate-900">Our partners are adding their trips</p>
              <p className="mt-2 text-slate-600">Tell us your flight and where you&apos;re going — we&apos;ll arrange a trusted driver for you.</p>
              <a href={whatsapp} className="mt-4 inline-flex rounded-xl bg-[#168C4B] px-5 py-3 text-sm font-bold text-white hover:bg-[#11723d]">
                Message us on WhatsApp
              </a>
            </div>
          )}

          <section className="mt-12 rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <h2 className="font-bold text-slate-900">Before you travel</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              <li>Check whether you need a visa for Malawi with the Department of Immigration before you fly — rules depend on your nationality.</li>
              <li>Prices are shown in Malawi kwacha (MWK); the US dollar amount is an estimate. Your card is charged in MWK.</li>
              <li>Book at least 12 hours before pickup so your driver can be confirmed.</li>
            </ul>
          </section>
        </div>
      </main>
    </>
  );
}
