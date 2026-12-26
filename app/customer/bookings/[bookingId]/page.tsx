"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import type { CustomerProfile } from "@/lib/customerAuth";
import { isUpcoming, money, tripDate, type CustomerTrip } from "@/lib/customerTrips";
import CustomerShell, { CustomerLoading } from "@/app/customer/_components/CustomerShell";
import { TripCard } from "@/app/customer/_components/TripPieces";
import { panel, panelTitle, primaryButton } from "@/app/components/booking/styles";

const FEE: Record<string, string> = { paid: "Paid", processing: "Checking your payment", failed: "Payment did not go through", refunded: "Refunded", partially_refunded: "Partly refunded", unpaid: "Not paid" };
const FARE: Record<string, string> = { paid: "Paid", cash_collected: "Paid in cash", cash_selected: "Cash to the conductor", processing: "Checking your payment", partially_paid: "Partly paid", failed: "Payment did not go through", refunded: "Refunded", unpaid: "Not paid" };

const back = { href: "/customer/dashboard", label: "Back to my trips" };

export default function BookingDetailsPage() {
  const params = useParams();
  const bookingId = params?.bookingId as string | undefined;
  const router = useRouter();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [trip, setTrip] = useState<CustomerTrip | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [today] = useState(() => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10));

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!bookingId) return setTrip(null);
      if (!(await getCurrentUser())) return router.push("/customer/login");
      const [profileData, res] = await Promise.all([
        fetch("/api/customers/profile").then((r) => r.json()).catch(() => null),
        fetch(`/api/customers/bookings?bookingId=${encodeURIComponent(bookingId)}`).catch(() => null),
      ]);
      const data = await res?.json().catch(() => null);
      if (cancelled) return;
      if (profileData?.profile) setProfile(profileData.profile);
      setFailed(!res?.ok);
      setTrip(data?.booking ?? null);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [bookingId, router]);

  if (trip === undefined) return <CustomerLoading active="trips" title="Your trip" />;

  if (!trip) {
    return (
      <CustomerShell active="trips" profile={profile} title="Your trip" back={back}>
        <section className={panel}>
          <h2 className={panelTitle}>{failed ? "We could not load this booking" : "We could not find this booking"}</h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">{failed ? "Check your connection and open it again." : "It may belong to another phone number or email than the ones on your account."}</p>
          <Link href="/customer/dashboard" className={`${primaryButton} mt-5 w-full sm:w-auto`}>Back to my trips</Link>
        </section>
      </CustomerShell>
    );
  }

  const seats = trip.seats || 1;
  const upcoming = isUpcoming(trip, today);
  const off = ["Cancelled", "Expired"].includes(trip.status ?? "");
  const person: [string, string | undefined][] = [["Name", trip.name], ["Phone", trip.phone], ["Email", trip.email], ["Student ID", trip.studentId], ["Booked on", tripDate(trip.createdAt)]];

  return (
    <CustomerShell active="trips" profile={profile} title="Your trip" subtitle={`Booking ${trip.bookingId ?? ""}`} back={back}>
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] lg:gap-6">
        <div className="min-w-0">
          <TripCard trip={trip} today={today} upcoming={upcoming} />
        </div>
        <div className="grid min-w-0 content-start gap-4 lg:gap-6">
          <section className={panel}>
            <h2 className={panelTitle}>Payment</h2>
            <dl className="mt-2 divide-y divide-[#e6ebf3]">
              <Line label="Booking fee" value={money(trip.bookingFeeAmount) || "None"} note={FEE[trip.bookingFeeStatus ?? "unpaid"]} />
              {trip.fare ? <Line label={seats > 1 ? `Bus fare, ${seats} seats` : "Bus fare"} value={money(trip.fare * seats)} note={off && trip.fareStatus === "unpaid" ? undefined : FARE[trip.fareStatus ?? "unpaid"]} /> : null}
              {trip.receiptNumber && <Line label="Receipt" value={trip.receiptNumber} />}
            </dl>
          </section>
          <section className={panel}>
            <h2 className={panelTitle}>Who is travelling</h2>
            <dl className="mt-2 divide-y divide-[#e6ebf3]">
              {person.filter(([, value]) => value).map(([label, value]) => (
                <Line key={label} label={label} value={value} />
              ))}
            </dl>
          </section>
          <section className="rounded-[20px] bg-navy p-5 text-white sm:p-7">
            <h2 className="text-lg font-extrabold leading-tight">Something wrong, or need a change?</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-white/85">Write to us and give your booking number, {trip.bookingId}.</p>
            <div className="mt-2 flex flex-wrap gap-x-6">
              <Link href="/customer/messages" className="inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-orange decoration-2 underline-offset-4">Write to us</Link>
              <Link href="/refunds" className="inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-orange decoration-2 underline-offset-4">Refund rules</Link>
            </div>
          </section>
        </div>
      </div>
    </CustomerShell>
  );
}

function Line({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="flex-none text-[15px] text-slate-text">{label}</dt>
      <dd className="min-w-0 break-words text-right text-[15px] font-bold [overflow-wrap:anywhere]">
        {value}
        {note && <span className="block text-sm font-normal text-slate-text">{note}</span>}
      </dd>
    </div>
  );
}
