"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authFetch, getCurrentUser } from "@/lib/auth";
import { FREE_CANCEL_HOURS } from "@/lib/bookingPolicy";
import type { CustomerProfile } from "@/lib/customerAuth";
import { daysAway, sortTrips, whenText, type CustomerTrip } from "@/lib/customerTrips";
import CustomerShell, { CustomerLoading, Notice } from "@/app/customer/_components/CustomerShell";
import { TripCard, TripRow } from "@/app/customer/_components/TripPieces";
import { panel, panelTitle, primaryButton } from "@/app/components/booking/styles";

type InboxItem = { id: string; title: string; message: string; read_at?: string | null };
const EARLIER_SHOWN = 5;

const loadTrips = async (): Promise<CustomerTrip[]> => {
  const res = await fetch("/api/customers/bookings");
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.bookings)) throw new Error("We could not load your trips. Check your connection and try again.");
  return data.bookings;
};

export default function MyTripsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [trips, setTrips] = useState<CustomerTrip[] | null>(null);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [error, setError] = useState("");
  const [linked, setLinked] = useState(0);
  const [showAll, setShowAll] = useState(false);
  // The date in Malawi (UTC+2 all year), so a trip counts through its own day.
  const [today] = useState(() => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10));

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!(await getCurrentUser())) return router.push("/customer/login");
      const json = (res: Response) => res.json().catch(() => null);
      void authFetch("/api/communications").then(json).then((data) => !cancelled && Array.isArray(data?.notifications) && setInbox(data.notifications)).catch(() => undefined);
      const [profileData, list] = await Promise.all([fetch("/api/customers/profile").then(json).catch(() => null), loadTrips().catch((e: Error) => e)]);
      if (cancelled) return;
      if (profileData?.profile) setProfile(profileData.profile);
      if (list instanceof Error) {
        setError(list.message);
        setTrips([]);
      } else setTrips(list);

      // Bookings made before signing up, with the same phone or email.
      const link = await fetch("/api/customers/link-guest-bookings", { method: "POST" }).then(json).catch(() => null);
      if (cancelled || !link?.linkedCount) return;
      setLinked(link.linkedCount);
      const fresh = await loadTrips().catch(() => null);
      if (!cancelled && fresh) setTrips(fresh);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!trips) return <CustomerLoading active="trips" title="My trips" />;

  const { upcoming, earlier } = sortTrips(trips, today);
  const [next, ...later] = upcoming;
  const unread = inbox.filter((item) => !item.read_at);
  const firstName = profile?.fullName?.split(" ")[0];

  return (
    <CustomerShell active="trips" profile={profile} unreadCount={unread.length} title={firstName ? `Hello, ${firstName}` : "My trips"} subtitle={next ? `Your next trip is ${whenText(daysAway(next, today))}` : "You have no trips planned"}>
      {error && <Notice tone="bad">{error}</Notice>}
      {linked > 0 && <Notice tone="good">{linked === 1 ? "We found 1 earlier booking of yours and added it here." : `We found ${linked} earlier bookings of yours and added them here.`}</Notice>}

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] lg:gap-6">
        <div className="grid min-w-0 content-start gap-4 lg:gap-6">
          {next ? (
            <section aria-label="Next trip">
              <TripCard trip={next} today={today} upcoming details />
            </section>
          ) : (
            <section className={panel}>
              <h2 className={panelTitle}>{trips.length ? "Where to next?" : "Your first trip starts here"}</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Choose your road and seat, pay with Airtel Money or Mpamba, and your ticket shows here.</p>
              <Link href="/trips" className={`${primaryButton} mt-5 w-full sm:w-auto`}>Find a bus</Link>
            </section>
          )}
          {later.length > 0 && <TripList title="Also coming up" trips={later} today={today} />}
          {earlier.length > 0 && (
            <TripList title="Earlier trips" trips={showAll ? earlier : earlier.slice(0, EARLIER_SHOWN)} today={today}>
              {earlier.length > EARLIER_SHOWN && !showAll && (
                <button type="button" onClick={() => setShowAll(true)} className="min-h-12 w-full border-t border-[#e6ebf3] text-[15px] font-bold text-navy hover:bg-[#f4f8fd]">
                  Show all {earlier.length}
                </button>
              )}
            </TripList>
          )}
        </div>

        <aside className="grid min-w-0 content-start gap-4 lg:gap-6">
          <section className={panel}>
            <h2 className={panelTitle}>Messages</h2>
            {inbox.length === 0 ? (
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">News about your trips shows here. You can also write to us.</p>
            ) : (
              <ul className="mt-2 divide-y divide-[#e6ebf3]">
                {inbox.slice(0, 3).map((item) => (
                  <li key={item.id} className="flex gap-3 py-3">
                    <span aria-hidden="true" className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${item.read_at ? "bg-[#d5deea]" : "bg-orange"}`} />
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold leading-snug">{item.title}</p>
                      <p className="line-clamp-2 text-sm leading-snug text-slate-text">{item.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/customer/messages" className="mt-3 inline-flex min-h-11 items-center text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">
              {inbox.length ? "Open messages" : "Write to us"}
            </Link>
          </section>
          <section className="rounded-[20px] bg-navy p-5 text-white sm:p-7">
            <h2 className="text-lg font-extrabold leading-tight">If your plans change</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-white/85">Tell us {FREE_CANCEL_HOURS} hours or more before the bus leaves. You can get the bus fare back, or move to another date once.</p>
            <Link href="/refunds" className="mt-2 inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-orange decoration-2 underline-offset-4">Read the refund rules</Link>
          </section>
        </aside>
      </div>
    </CustomerShell>
  );
}

function TripList({ title, trips, today, children }: { title: string; trips: CustomerTrip[]; today: string; children?: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
      <h2 className={`${panelTitle} px-5 pb-1 pt-5 sm:px-6`}>{title}</h2>
      <ul className="divide-y divide-[#e6ebf3]">
        {trips.map((trip) => (
          <TripRow key={trip.bookingId} trip={trip} today={today} />
        ))}
      </ul>
      {children}
    </section>
  );
}
