import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteFooter from "../../../components/home/SiteFooter";
import { formatMwk } from "@/lib/currency";
import { approxUsd } from "@/lib/visitorBooking";
import { getUsdExchangeRate, getVisitorTransfer } from "@/lib/visitorTransfers";
import VisitorBookingForm from "./VisitorBookingForm";

export const metadata: Metadata = {
  title: "Book your transfer",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export default async function BookTransferPage({ params }: PageProps) {
  const { id } = await params;
  const [offer, usdRate] = await Promise.all([getVisitorTransfer(id).catch(() => null), getUsdExchangeRate().catch(() => null)]);
  if (!offer) notFound();

  const usd = approxUsd(offer.price, usdRate);

  return (
    <>
      <main className="min-h-screen bg-slate-50 px-6 py-12">
        <div className="mx-auto max-w-3xl">
          <Link href="/visit-malawi" className="text-sm font-semibold text-[#0f3f78]">
            ← All transfers
          </Link>
          <div className="mt-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <p className="text-sm font-semibold uppercase tracking-[0.25em] text-[#0f3f78]">Book your transfer</p>
            <h1 className="mt-2 text-2xl font-black text-slate-900">
              {offer.from} → {offer.to}
            </h1>
            <p className="mt-2 text-slate-600">
              {[offer.operator.name, offer.vehicle?.name, offer.maxPassengers ? `up to ${offer.maxPassengers} people` : "", offer.maxBags !== null ? `${offer.maxBags} bags` : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {offer.description && <p className="mt-2 text-sm text-slate-500">{offer.description}</p>}
            <p className="mt-4 text-xl font-black text-slate-900">
              {formatMwk(offer.price)} <span className="text-sm font-semibold text-slate-500">{usd ? `${usd} · ` : ""}whole vehicle</span>
            </p>

            <VisitorBookingForm
              transferId={offer.id}
              tripKind={offer.tripKind}
              maxPassengers={offer.maxPassengers}
              maxBags={offer.maxBags}
              price={offer.price}
            />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
