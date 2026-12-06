import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "../components/home/SiteFooter";
import WhatsAppButton from "../components/WhatsAppButton";
import { formatMwk } from "@/lib/currency";
import { approxUsd } from "@/lib/visitorBooking";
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

function OfferCard({ offer, usdRate }: { offer: VisitorTransferOffer; usdRate: number | null }) {
  const photo = offer.vehicle?.photos[0];
  const usd = approxUsd(offer.price, usdRate);
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
        <img src={photo} alt={offer.vehicle?.name ?? "Vehicle"} className="h-40 w-full object-cover" />
      ) : (
        <div className="grid h-40 place-items-center bg-[linear-gradient(135deg,#0D2E5C,#1A5FA8)] px-4 text-center text-sm font-black text-white">
          {offer.from}
          <span className="mx-1 text-orange-300">→</span>
          {offer.to}
        </div>
      )}
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-bold text-slate-900">
          {offer.from} <span className="text-[#0f3f78]">→</span> {offer.to}
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          {[
            offer.operator.name,
            offer.vehicle?.name,
            offer.maxPassengers ? `up to ${offer.maxPassengers} people` : "",
            offer.maxBags !== null && offer.maxBags !== undefined ? `${offer.maxBags} bags` : "",
            offer.travelMinutes ? `about ${offer.travelMinutes >= 90 ? `${Math.round(offer.travelMinutes / 30) / 2} h` : `${offer.travelMinutes} min`}` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {offer.description && <p className="mt-2 text-sm text-slate-500">{offer.description}</p>}
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div>
            <p className="text-lg font-black text-slate-900">{formatMwk(offer.price)}</p>
            <p className="text-xs text-slate-500">{usd ? `${usd} · ` : ""}whole vehicle</p>
          </div>
          <Link href={`/visit-malawi/book/${offer.id}`} className="rounded-xl bg-[#0f3f78] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0a2d56]">
            Book
          </Link>
        </div>
      </div>
    </article>
  );
}

function Section({ id, title, intro, offers, usdRate }: { id: string; title: string; intro: string; offers: VisitorTransferOffer[]; usdRate: number | null }) {
  if (!offers.length) return null;
  return (
    <section id={id} className="mt-12 scroll-mt-24">
      <h2 className="text-2xl font-black text-slate-900">{title}</h2>
      <p className="mt-1 text-slate-600">{intro}</p>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {offers.map((offer) => (
          <OfferCard key={offer.id} offer={offer} usdRate={usdRate} />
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
        <section className="bg-[linear-gradient(135deg,#0B1931,#0D2E5C)] px-6 py-16 text-white">
          <div className="mx-auto max-w-5xl">
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-orange-300">Visit Malawi</p>
            <h1 className="mt-3 text-4xl font-black sm:text-5xl">Your ride is waiting when you land</h1>
            <p className="mt-4 max-w-2xl text-lg text-white/80">
              Airport pickups at Lilongwe and Blantyre, and private transfers to Lake Malawi, the national parks and the mountains — with trusted,
              verified local drivers. Book and pay online; we&apos;ll email your driver&apos;s name and phone number before you arrive.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#airport" className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#0f3f78]">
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
              <a href={whatsapp} className="mt-4 inline-flex rounded-xl bg-[#25D366] px-5 py-3 text-sm font-bold text-white">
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
      <SiteFooter />
      <WhatsAppButton />
    </>
  );
}
