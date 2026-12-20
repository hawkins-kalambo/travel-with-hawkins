import Link from "next/link";
import { formatMwk } from "@/lib/currency";
import { approxUsd } from "@/lib/visitorBooking";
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
    <article className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${photo ? "" : "border-t-4 border-t-orange"}`}>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
        <img src={photo} alt={offer.vehicle?.name ?? "Vehicle"} className="h-40 w-full object-cover" />
      )}
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-bold text-slate-900">
          {offer.from} <span className="text-navy">→</span> {offer.to}
        </h3>
        <p className="mt-1 text-sm text-slate-text">
          {[
            offer.operator.name,
            offer.vehicle?.name,
            offer.maxPassengers ? `up to ${offer.maxPassengers} people` : "",
            offer.maxBags !== null && offer.maxBags !== undefined ? `${offer.maxBags} bags` : "",
            travelTime(offer.travelMinutes),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {offer.description && <p className="mt-2 text-sm text-slate-text">{offer.description}</p>}
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div>
            <p className="text-lg font-black text-slate-900">{formatMwk(offer.price)}</p>
            <p className="text-xs text-slate-text">{usd ? `${usd} · ` : ""}whole vehicle</p>
          </div>
          <Link
            href={`/visit-malawi/book/${offer.id}`}
            className="inline-flex min-h-11 items-center rounded-lg bg-orange px-5 text-sm font-bold text-navy transition hover:bg-orange-bright"
          >
            Book
          </Link>
        </div>
      </div>
    </article>
  );
}
