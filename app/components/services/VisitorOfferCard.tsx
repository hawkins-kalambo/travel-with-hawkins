import Link from "next/link";
import { formatMwk } from "@/lib/currency";
import { approxUsd } from "@/lib/visitorBooking";
import { listingButton, listingCard, listingPrice, listingTitle } from "./listing";
import type { VisitorTransferOffer } from "@/lib/visitorTransfers";

function travelTime(minutes: number | null): string {
  if (!minutes) return "";
  return `about ${minutes >= 90 ? `${Math.round(minutes / 30) / 2} h` : `${minutes} min`}`;
}

// One airport or tourist trip, booked through the Visit Malawi checkout
// (/visit-malawi/book/[id]). Used on /visit-malawi, /airport-taxi and /tours.
export default function VisitorOfferCard({ offer, usdRate }: { offer: VisitorTransferOffer; usdRate: number | null }) {
  const photo = offer.vehicle?.photos[0];
  const usd = approxUsd(offer.price, usdRate);
  return (
    <article className={`${listingCard} overflow-hidden`}>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
        <img src={photo} alt={offer.vehicle?.name ?? "Vehicle"} className="-mx-5 -mt-5 mb-4 h-44 w-[calc(100%+2.5rem)] max-w-none object-cover" />
      )}
      <div className="flex flex-1 flex-col">
        <h3 className={listingTitle}>
          {offer.from} to {offer.to}
        </h3>
        <p className="mt-1 text-[15px] leading-snug text-slate-text">
          {[
            offer.operator.name,
            offer.vehicle?.name,
            offer.maxPassengers ? `up to ${offer.maxPassengers} people` : "",
            offer.maxBags !== null && offer.maxBags !== undefined ? `${offer.maxBags} bags` : "",
            travelTime(offer.travelMinutes),
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        {offer.description && <p className="mt-2 text-[15px] leading-snug text-[#33435c]">{offer.description}</p>}
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div>
            <p className={listingPrice}>{formatMwk(offer.price)}</p>
            <p className="text-sm text-slate-text">{usd ? `${usd}, ` : ""}whole vehicle</p>
          </div>
          <Link
            href={`/visit-malawi/book/${offer.id}`}
            className={listingButton}
          >
            Book
          </Link>
        </div>
      </div>
    </article>
  );
}
