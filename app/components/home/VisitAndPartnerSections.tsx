import Link from "next/link";
import { IconCheck } from "../Icon";

const VISIT_POINTS = [
  "Kamuzu International Airport (LLW)",
  "Chileka International Airport (BLZ)",
  "Trips to Lake Malawi, Liwonde and Mulanje",
];

// For tourists and visitors: points to the Visit Malawi page, where
// airport pickups and tourist trips are booked and paid by card.
export function VisitMalawiSection() {
  return (
    <section className="bg-white px-4 py-12 sm:px-8 sm:py-16">
      <div className="mx-auto grid max-w-6xl gap-6 rounded-3xl bg-navy p-6 text-white sm:p-10 md:grid-cols-[1.2fr_1fr] md:items-center">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-orange">Visiting Malawi?</p>
          <h2 className="mt-2 text-2xl font-black sm:text-3xl">Your driver waits at arrivals</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-white/85 sm:text-base">
            Airport pickups at Lilongwe and Blantyre, and private trips to the lake, parks and mountains. Pay by card, with prices in kwacha and a dollar estimate.
          </p>
          <Link
            href="/visit-malawi"
            className="mt-5 inline-flex min-h-12 items-center justify-center rounded-lg bg-orange px-6 text-sm font-bold text-navy transition hover:bg-orange-bright"
          >
            Plan my arrival
          </Link>
        </div>
        <ul className="grid gap-3 text-sm">
          {VISIT_POINTS.map((point) => (
            <li key={point} className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-3">
              <IconCheck className="h-4 w-4 shrink-0 text-orange" />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// For bus companies, car hire firms and tour operators.
export function PartnerSection() {
  return (
    <section className="bg-off-white px-4 py-12 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h2 className="text-xl font-black text-navy sm:text-2xl">Run buses, cars or tours?</h2>
          <p className="mt-1 max-w-xl text-sm text-slate-text">
            List them on Travel With Hawkins and get bookings from travellers across Malawi, paid by mobile money or card.
          </p>
        </div>
        <Link
          href="/operator/register"
          className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-lg border-2 border-navy px-6 text-sm font-bold text-navy transition hover:bg-navy hover:text-white"
        >
          Become a partner
        </Link>
      </div>
    </section>
  );
}
