import Image from "next/image";
import { IconArrowRight, IconRoute } from "../Icon";
import { formatMwk } from "@/lib/currency";
import { operatorsLine, routePhoto, type RouteCard } from "@/lib/routeCards";

// Shown only until the live routes load (or if they can't be loaded): the
// original campus routes, so the section is never empty.
const MZUNI = "Mzuzu University (MZUNI)";
export const FALLBACK_ROUTE_CARDS: RouteCard[] = [
  { town: "Lilongwe", fare: 70000 },
  { town: "Blantyre", fare: 120000 },
  { town: "Zomba", fare: 110000 },
  { town: "Kasungu", fare: 60000 },
  { town: "Karonga", fare: 45000 },
].map((route, index) => ({
  key: `fallback-${route.town}`,
  from: route.town,
  to: MZUNI,
  fromLabel: route.town,
  toLabel: "MZUNI",
  fare: route.fare,
  operators: [],
  campus: true,
  order: index,
}));

type PopularRoutesSectionProps = {
  routes: RouteCard[];
  onBookRoute: (route: RouteCard) => void;
  onCustomize: () => void;
};

export default function PopularRoutesSection({ routes, onBookRoute, onCustomize }: PopularRoutesSectionProps) {
  const cards = (routes.length > 0 ? routes : FALLBACK_ROUTE_CARDS).slice(0, 11);

  return (
    <section id="routes" className="scroll-mt-24 bg-navy-midnight px-4 py-12 sm:py-16">
      <div className="mx-auto max-w-7xl">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-orange">Popular Routes</p>
            <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">Top Destinations</h2>
          </div>
          <a href="/routes" className="shrink-0 rounded-lg px-2 py-2 text-xs font-bold text-white/80 transition hover:text-orange focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/30 sm:text-sm">
            View all routes →
          </a>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {cards.map((route) => {
            const photo = routePhoto(route);
            return (
              <article key={route.key} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border-light bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-orange/40 hover:shadow-lg">
                {photo ? (
                  <Image
                    src={photo}
                    width={420}
                    height={170}
                    sizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, (max-width: 1279px) 25vw, 17vw"
                    className="h-24 w-full object-cover transition duration-500 group-hover:scale-105 sm:h-28"
                    alt={`${route.fromLabel} to ${route.toLabel}`}
                  />
                ) : (
                  <div className="grid h-24 place-items-center bg-[linear-gradient(135deg,#0D2E5C,#1A5FA8)] px-3 text-center text-white sm:h-28">
                    <p className="text-sm font-black leading-5">
                      {route.fromLabel}
                      <span className="mx-1 text-orange">→</span>
                      {route.toLabel}
                    </p>
                  </div>
                )}
                <div className="flex flex-1 flex-col p-3">
                  <h3 className="flex items-center gap-1.5 text-sm font-black leading-5 text-navy">
                    <span className="truncate">{route.fromLabel}</span>
                    <IconArrowRight className="h-3.5 w-3.5 shrink-0 text-orange" title="One-way route" />
                    <span className="truncate">{route.toLabel}</span>
                  </h3>
                  <p className="mt-1 truncate text-[11px] text-slate-500">{operatorsLine(route.operators)}</p>
                  <p className="mt-1 text-xs font-black text-navy">{route.fare ? `From ${formatMwk(route.fare)}` : "Fare on request"}</p>
                  <div className="mt-auto pt-2">
                    <button
                      onClick={() => onBookRoute(route)}
                      className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-navy/25 px-3 py-2 text-xs font-black text-navy transition hover:border-orange hover:bg-orange hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/30"
                    >
                      Book Now
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border-light bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-orange/40 hover:shadow-lg">
            <div className="grid h-24 place-items-center bg-[linear-gradient(135deg,#0B1931,#0D2E5C)] text-white sm:h-28">
              <div className="grid h-12 w-12 place-items-center rounded-xl border border-white/20 bg-white/10 transition group-hover:scale-105">
                <IconRoute className="h-6 w-6" title="Customized route" />
              </div>
            </div>
            <div className="flex flex-1 flex-col p-3">
              <h3 className="text-sm font-black leading-5 text-navy">Customized Route</h3>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">Choose any town or campus to leave from and travel to.</p>
              <button
                type="button"
                onClick={onCustomize}
                className="mt-auto inline-flex min-h-11 items-center justify-center rounded-lg border border-navy/25 px-3 py-2 text-xs font-black text-navy transition hover:bg-orange hover:border-orange hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/30"
              >
                Customize Route
              </button>
            </div>
          </article>
        </div>

        <div className="mt-6 flex justify-center">
          <a
            href="/routes"
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/40 px-6 text-sm font-black text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/30"
          >
            View All Routes
          </a>
        </div>
      </div>
    </section>
  );
}
