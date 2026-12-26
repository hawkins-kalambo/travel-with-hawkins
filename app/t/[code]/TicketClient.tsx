"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import TripTicket, { TicketField, TripLine } from "../../components/booking/TripTicket";
import { panel, primaryButton } from "../../components/booking/styles";

type Ticket = {
  bookingId: string;
  link: string;
  name: string | null;
  from: string | null;
  to: string | null;
  travelDate: string | null;
  departureTime: string | null;
  boardingPoint: string | null;
  seats: number;
  seatNumbers: string[];
  operatorName: string | null;
  bus: { name: string; registration: string | null } | null;
  state: "valid" | "boarded" | "unconfirmed" | "cancelled" | "expired";
  farePaid: boolean;
};

const STATE: Record<Ticket["state"], { label: string; tone: string }> = {
  valid: { label: "Valid", tone: "bg-[#e6f4ec] text-[#0f6b38]" },
  boarded: { label: "Boarded", tone: "bg-[#e4ecf7] text-navy" },
  unconfirmed: { label: "Not paid yet", tone: "bg-orange-soft text-orange-text" },
  cancelled: { label: "Cancelled", tone: "bg-red-100 text-red-800" },
  expired: { label: "Expired", tone: "bg-red-100 text-red-800" },
};

function longDate(date: string | null) {
  if (!date) return "";
  return new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-navy-midnight pb-10 text-navy-midnight print:bg-white">
      <div className="mx-auto max-w-md px-4">
        <header className="flex items-center justify-between gap-3 py-4 text-white print:hidden">
          <Link href="/" className="flex min-h-11 items-center gap-2.5 text-[15px] font-bold leading-tight">
            <Image src="/logo-white.png" width={36} height={36} className="h-8 w-8 object-contain" alt="" />
            Travel with Hawkins
          </Link>
          <span className="text-sm text-white/80">Bus ticket</span>
        </header>
        {children}
      </div>
    </main>
  );
}

export default function TicketClient({ code }: { code: string }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/tickets/${encodeURIComponent(code)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then(async (result) => {
        if (cancelled) return;
        if (!result?.success) return setError(String(result?.error || "Ticket not found"));
        setTicket(result.ticket);
        const url = await QRCode.toDataURL(result.ticket.link, { margin: 1, width: 560, errorCorrectionLevel: "M", color: { dark: "#0D2655", light: "#FFFFFF" } });
        if (!cancelled) setQr(url);
      })
      .catch(() => !cancelled && setError("Couldn't load your ticket. Check your connection and try again."));
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (error) {
    return (
      <Shell>
        <section className={panel}>
          <h1 className="text-xl font-extrabold text-navy">We could not open this ticket</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-text">{error.replace(/[.\s]+$/, "")}. Check the link in your SMS, or find your booking with its ID.</p>
          <Link href="/payment" className={`${primaryButton} mt-5 w-full`}>Find my booking</Link>
        </section>
      </Shell>
    );
  }
  if (!ticket) {
    return (
      <Shell>
        <div role="status" aria-label="Loading your ticket" className="h-[34rem] animate-pulse rounded-[20px] bg-white/10" />
      </Shell>
    );
  }

  const state = STATE[ticket.state];
  const usable = ticket.state === "valid" || ticket.state === "boarded";
  const seatText = ticket.seatNumbers.length ? ticket.seatNumbers.join(", ") : `${ticket.seats} seat${ticket.seats === 1 ? "" : "s"}`;

  return (
    <Shell>
      <h1 className="sr-only">Bus ticket {ticket.bookingId}</h1>
      <TripTicket
        operator={ticket.operatorName ? { name: ticket.operatorName } : null}
        vehicle={ticket.bus ? [ticket.bus.name, ticket.bus.registration].filter(Boolean).join(", ") : null}
        corner={<span className={`ml-auto flex-none rounded-full px-3 py-1 text-[13px] font-bold ${state.tone}`}>{state.label}</span>}
        top={
          <>
            <TripLine from={ticket.from ?? ""} to={ticket.to ?? ""} departs={null} large />
            <p className="mt-2 text-[15px] font-semibold text-slate-text">{longDate(ticket.travelDate)}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              {[
                { label: "Leaves", value: ticket.departureTime ?? "By SMS" },
                { label: ticket.seats === 1 ? "Seat" : "Seats", value: seatText },
              ].map((item) => (
                <div key={item.label} className="rounded-xl bg-[#eef3fa] px-3.5 py-2.5">
                  <dt className="text-[13px] leading-snug text-slate-text">{item.label}</dt>
                  <dd className="text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-navy">{item.value}</dd>
                </div>
              ))}
            </dl>
            <dl className="mt-4 grid gap-3">
              <TicketField label="Passenger" value={ticket.name} empty="Passenger" />
              {ticket.boardingPoint && <TicketField label="Get on at" value={ticket.boardingPoint} />}
              <TicketField label="Bus fare" value={ticket.farePaid ? "Paid" : "Pay the conductor in cash, or online before you travel"} />
            </dl>
          </>
        }
      >
        <div className="text-center">
          {usable && qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- QR drawn in the browser as a data URL
            <img src={qr} alt={`QR code for booking ${ticket.bookingId}`} className="mx-auto h-60 w-60 [image-rendering:pixelated]" />
          ) : usable ? (
            <div className="mx-auto h-60 w-60 animate-pulse rounded-xl bg-slate-100" />
          ) : (
            <p className="mx-auto max-w-xs py-4 text-[15px] leading-relaxed text-slate-text">
              {ticket.state === "unconfirmed" ? "Pay the booking fee to confirm your seat. Your QR code shows here once it is paid." : "This booking can no longer be used to travel."}
            </p>
          )}
          <p className="mt-1 text-lg font-extrabold tracking-wide text-navy">{ticket.bookingId}</p>
          {usable && <p className="text-sm text-slate-text">Show this code to the conductor when you board.</p>}
        </div>
      </TripTicket>

      <div className="mt-4 grid gap-2.5 print:hidden">
        {ticket.state === "unconfirmed" && (
          <Link href={`/payment?bookingId=${encodeURIComponent(ticket.bookingId)}`} className={primaryButton}>
            Pay the booking fee
          </Link>
        )}
        {usable && (
          <>
            {!ticket.farePaid && (
              <Link href={`/payment?bookingId=${encodeURIComponent(ticket.bookingId)}`} className={primaryButton}>
                Pay the fare online
              </Link>
            )}
            <button type="button" onClick={() => window.print()} className={ticket.farePaid ? primaryButton : `${primaryButton} !bg-transparent !text-white ring-[1.5px] ring-inset ring-white/50 hover:!bg-white/10`}>
              Save or print
            </button>
            <p className="pt-1 text-center text-sm leading-relaxed text-white/80">Take a screenshot too, so you can show it without internet.</p>
          </>
        )}
        {(ticket.state === "cancelled" || ticket.state === "expired") && (
          <Link href="/trips" className={primaryButton}>
            Find another bus
          </Link>
        )}
      </div>
    </Shell>
  );
}
