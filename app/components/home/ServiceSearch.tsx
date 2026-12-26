"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { formatMwk } from "@/lib/currency";
import type { VisitorTransferOffer } from "@/lib/visitorTransfers";
import { isCityTaxi } from "@/lib/serviceKinds";
import { IconBus, IconCar, IconChevronRight, IconCompass, IconPlane } from "../Icon";
import type { CarHireListing, TaxiFare } from "@/lib/serviceListings";

export type ServiceTab = "bus" | "car" | "airport" | "tours";
type TabId = ServiceTab;

const TABS: { id: TabId; label: string; Icon: typeof IconBus }[] = [
  { id: "bus", label: "Bus", Icon: IconBus },
  { id: "car", label: "Car hire", Icon: IconCar },
  { id: "airport", label: "Airport & taxi", Icon: IconPlane },
  { id: "tours", label: "Tours", Icon: IconCompass },
];

type ServiceSearchProps = {
  tab: ServiceTab;
  onTabChange: (tab: ServiceTab) => void;
  busForm: ReactNode;
  onBookCar: (listing: CarHireListing) => void;
  onBookTaxi: (fare: TaxiFare) => void;
};

// The home page's main box (redesign option A): one tab per service, so
// car hire, airport pickups and tours sit next to buses instead of further
// down the page. Every tab shows only what partners have actually listed,
// and falls back to a WhatsApp request when nothing is listed yet.
export default function ServiceSearch({ tab, onTabChange: setTab, busForm, onBookCar, onBookTaxi }: ServiceSearchProps) {
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ bus: null, car: null, airport: null, tours: null });
  const listings = useListings(tab !== "bus");

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.findIndex((item) => item.id === tab);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  };

  return (
    <div className="relative z-10 mx-auto max-w-[1168px] px-3 sm:px-6">
      <div className="-mt-9 rounded-[22px] bg-white text-text-dark shadow-[0_20px_54px_rgba(11,25,49,0.2)] lg:-mt-[70px]">
        <div role="tablist" aria-label="What do you want to book?" className="grid grid-cols-4 border-b border-slate-200">
          {TABS.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                ref={(element) => {
                  tabRefs.current[id] = element;
                }}
                id={`service-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`service-panel-${id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(id)}
                onKeyDown={onTabKey}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-xs sm:text-[13px] font-bold transition first:rounded-tl-[22px] last:rounded-tr-[22px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-orange/40 sm:flex-row sm:gap-2.5 sm:text-base ${
                  active ? "text-navy shadow-[inset_0_-3px_0_var(--orange)]" : "text-slate-text hover:text-navy"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="text-center leading-tight">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-3.5 sm:px-7 sm:pb-6 sm:pt-6">
          <div role="tabpanel" id="service-panel-bus" aria-labelledby="service-tab-bus" hidden={tab !== "bus"}>
            {busForm}
          </div>
          {tab === "car" && (
            <Panel id="car">
              <CarPanel listings={listings.cars} onBook={onBookCar} />
            </Panel>
          )}
          {tab === "airport" && (
            <Panel id="airport">
              <AirportPanel offers={listings.airport} fares={listings.taxi} onBookTaxi={onBookTaxi} />
            </Panel>
          )}
          {tab === "tours" && (
            <Panel id="tours">
              <ToursPanel offers={listings.tours} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function Panel({ id, children }: { id: TabId; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`service-panel-${id}`} aria-labelledby={`service-tab-${id}`}>
      {children}
    </div>
  );
}

type Listings = {
  cars: CarHireListing[] | null;
  taxi: TaxiFare[] | null;
  airport: VisitorTransferOffer[] | null;
  tours: VisitorTransferOffer[] | null;
};

// Loaded once, the first time a non-bus tab is opened. null = still loading.
function useListings(enabled: boolean): Listings {
  const [data, setData] = useState<Listings>({ cars: null, taxi: null, airport: null, tours: null });
  const started = useRef(false);

  useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    const get = async <T,>(url: string, pick: (json: Record<string, unknown>) => unknown): Promise<T[]> => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        const json = (await res.json()) as Record<string, unknown>;
        const list = json?.success ? pick(json) : null;
        return Array.isArray(list) ? (list as T[]) : [];
      } catch {
        return [];
      }
    };
    void Promise.all([
      get<CarHireListing>("/api/car-hire-listings", (json) => json.carHireListings),
      get<TaxiFare>("/api/taxi-fares", (json) => json.taxiFares),
      get<VisitorTransferOffer>("/api/visitor-transfers", (json) => json.transfers),
    ]).then(([cars, taxi, transfers]) => {
      setData({
        cars,
        taxi: taxi.filter(isCityTaxi),
        airport: transfers.filter((offer) => offer.tripKind === "airport_pickup" || offer.tripKind === "airport_dropoff"),
        tours: transfers.filter((offer) => offer.tripKind === "destination_trip"),
      });
    });
  }, [enabled]);

  return data;
}

function Loading() {
  return (
    <div className="grid gap-2" aria-busy="true" aria-label="Loading">
      <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
      <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
    </div>
  );
}

function ListingRow({ title, detail, price, unit, action }: { title: string; detail: string; price: string; unit: string; action: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 p-3 sm:flex-nowrap">
      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
        <p className="font-semibold leading-snug text-slate-900">{title}</p>
        {detail && <p className="text-xs text-slate-text">{detail}</p>}
      </div>
      <div className="flex-1 sm:flex-none sm:text-right">
        <p className="whitespace-nowrap font-bold text-slate-900">{price}</p>
        <p className="text-xs text-slate-text">{unit}</p>
      </div>
      {action}
    </li>
  );
}

const bookButton = "inline-flex min-h-11 items-center justify-center rounded-lg bg-orange px-4 text-sm font-bold text-navy transition hover:bg-orange-bright";

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy hover:underline">
      {children}
      <IconChevronRight className="h-4 w-4" />
    </Link>
  );
}


function CarPanel({ listings, onBook }: { listings: CarHireListing[] | null; onBook: (listing: CarHireListing) => void }) {
  if (!listings) return <Loading />;

  if (listings.length > 0) {
    return (
      <div>
        <p className="mb-3 text-sm text-slate-text">Cars listed by our partners. Prices are per day.</p>
        <ul className="grid gap-2">
          {listings.slice(0, 3).map((listing) => (
            <ListingRow
              key={listing.id}
              title={listing.vehicleLabel}
              detail={[listing.driverIncluded ? "With driver" : "Self-drive", listing.capacity ? `${listing.capacity} seats` : "", listing.operatorDisplayName].filter(Boolean).join(" · ")}
              price={formatMwk(listing.dailyRate)}
              unit="per day"
              action={
                <button type="button" onClick={() => onBook(listing)} className={bookButton}>
                  Book
                </button>
              }
            />
          ))}
        </ul>
        <MoreLink href="/car-hire">{listings.length > 3 ? `See all ${listings.length} cars` : "More about car hire"}</MoreLink>
      </div>
    );
  }

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <div>
          <p className="font-semibold text-slate-900">Cars with or without a driver, in any town</p>
          <p className="mt-1 text-sm text-slate-text">Tell us the town, the days and whether you need a driver. We call you back with a car from a trusted partner.</p>
        </div>
        <RequestLink href="/request/car-hire">Request a car</RequestLink>
      </div>
    </div>
  );
}

function AirportPanel({ offers, fares, onBookTaxi }: { offers: VisitorTransferOffer[] | null; fares: TaxiFare[] | null; onBookTaxi: (fare: TaxiFare) => void }) {
  if (!offers || !fares) return <Loading />;

  return (
    <div>
      {offers.length > 0 || fares.length > 0 ? (
        <ul className="grid gap-2">
          {offers.slice(0, 2).map((offer) => (
            <ListingRow
              key={offer.id}
              title={`${offer.from} → ${offer.to}`}
              detail={[offer.vehicle?.name, offer.maxPassengers ? `up to ${offer.maxPassengers} people` : "", offer.operator.name].filter(Boolean).join(" · ")}
              price={formatMwk(offer.price)}
              unit="whole vehicle"
              action={
                <Link href={`/visit-malawi/book/${offer.id}`} className={bookButton}>
                  Book
                </Link>
              }
            />
          ))}
          {fares.slice(0, offers.length ? 2 : 3).map((fare) => (
            <ListingRow
              key={fare.id}
              title={`${fare.originLabel} → ${fare.destinationLabel}`}
              detail={`Taxi · ${fare.operatorDisplayName}`}
              price={formatMwk(fare.fare)}
              unit="fixed fare"
              action={
                <button type="button" onClick={() => onBookTaxi(fare)} className={bookButton}>
                  Book
                </button>
              }
            />
          ))}
        </ul>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <p className="font-semibold text-slate-900">Pickups at Kamuzu International (LLW) and Chileka (BLZ)</p>
            <p className="mt-1 text-sm text-slate-text">Send your flight number and where you&apos;re going. We call you with a driver and the price.</p>
          </div>
          <RequestLink href="/request/airport-pickup">Request a pickup</RequestLink>
        </div>
      )}
      <MoreLink href="/airport-taxi">Airport pickups and taxis</MoreLink>
    </div>
  );
}

function ToursPanel({ offers }: { offers: VisitorTransferOffer[] | null }) {
  if (!offers) return <Loading />;

  return (
    <div>
      {offers.length > 0 ? (
        <ul className="grid gap-2">
          {offers.slice(0, 3).map((offer) => (
            <ListingRow
              key={offer.id}
              title={`${offer.from} → ${offer.to}`}
              detail={[offer.vehicle?.name, offer.maxPassengers ? `up to ${offer.maxPassengers} people` : "", offer.operator.name].filter(Boolean).join(" · ")}
              price={formatMwk(offer.price)}
              unit="whole vehicle"
              action={
                <Link href={`/visit-malawi/book/${offer.id}`} className={bookButton}>
                  Book
                </Link>
              }
            />
          ))}
        </ul>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <p className="font-semibold text-slate-900">Private trips to Lake Malawi, Liwonde, Mulanje and more</p>
            <p className="mt-1 text-sm text-slate-text">Tell us where and when. We arrange a vehicle and a trusted driver for your group.</p>
          </div>
          <RequestLink href="/request/tour">Plan a trip</RequestLink>
        </div>
      )}
      <MoreLink href="/tours">All tours and trips</MoreLink>
    </div>
  );
}

function RequestLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-12 items-center justify-center rounded-lg bg-orange px-5 text-sm font-bold text-navy transition hover:bg-orange-bright">
      {children}
    </Link>
  );
}
