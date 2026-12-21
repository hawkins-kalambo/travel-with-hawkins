"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";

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
  valid: { label: "Valid ticket", tone: "bg-green-100 text-green-900" },
  boarded: { label: "Boarded", tone: "bg-sky-100 text-navy" },
  unconfirmed: { label: "Not confirmed yet", tone: "bg-amber-100 text-amber-900" },
  cancelled: { label: "Cancelled", tone: "bg-red-100 text-red-800" },
  expired: { label: "Expired", tone: "bg-red-100 text-red-800" },
};

function longDate(date: string | null) {
  if (!date) return "";
  return new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function Field({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-semibold text-slate-900">{value}</dd>
    </div>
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
      <main className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h1 className="text-xl font-bold text-navy">Ticket not found</h1>
          <p className="mt-2 text-sm text-slate-600">{error} Check the link in your SMS, or find your booking with its ID.</p>
          <Link href="/payment" className="mt-4 inline-block font-semibold text-navy underline">Find my booking</Link>
        </div>
      </main>
    );
  }
  if (!ticket) return <main className="mx-auto max-w-md px-4 py-12 text-sm text-slate-500">Loading your ticket…</main>;

  const state = STATE[ticket.state];
  const usable = ticket.state === "valid" || ticket.state === "boarded";
  const seatText = ticket.seatNumbers.length ? `No. ${ticket.seatNumbers.join(", ")}` : `${ticket.seats} seat${ticket.seats === 1 ? "" : "s"}`;

  return (
    <main className="mx-auto max-w-md px-4 py-6 sm:py-10">
      <article className="overflow-hidden rounded-3xl bg-white shadow-lg ring-1 ring-slate-200 print:shadow-none">
        <header className="bg-navy px-5 py-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">Travel with Hawkins · Bus ticket</p>
          <p className="mt-2 text-2xl font-extrabold leading-tight">
            {ticket.from ?? "—"} <span className="text-orange">→</span> {ticket.to ?? "—"}
          </p>
          <p className="mt-1 text-sm text-white/80">{longDate(ticket.travelDate)}{ticket.departureTime ? ` · ${ticket.departureTime}` : ""}</p>
        </header>

        <div className="px-5 pt-5 text-center">
          <span className={`inline-flex rounded-full px-3 py-1 text-sm font-bold ${state.tone}`}>{state.label}</span>
          {usable && qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- QR drawn in the browser as a data URL
            <img src={qr} alt={`QR code for booking ${ticket.bookingId}`} className="mx-auto mt-4 h-64 w-64 [image-rendering:pixelated]" />
          ) : usable ? (
            <div className="mx-auto mt-4 h-64 w-64 animate-pulse rounded-xl bg-slate-100" />
          ) : (
            <p className="mx-auto mt-4 max-w-xs text-sm text-slate-600">
              {ticket.state === "unconfirmed"
                ? "Pay the booking fee to confirm your seat. Your QR code shows here once it's paid."
                : "This booking can't be used to travel."}
            </p>
          )}
          <p className="mt-2 font-mono text-lg font-bold tracking-wider text-navy">{ticket.bookingId}</p>
          {usable && <p className="text-xs text-slate-500">Show this QR code to the conductor when you board.</p>}
        </div>

        <div className="relative my-5 border-t-2 border-dashed border-slate-200">
          <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-slate-50" aria-hidden />
          <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-slate-50" aria-hidden />
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 pb-5 text-sm">
          <Field label="Passenger" value={ticket.name || "—"} wide />
          <Field label="Seats" value={seatText} />
          <Field label="Departs" value={ticket.departureTime ?? "See SMS"} />
          {ticket.boardingPoint && <Field label="Boarding point" value={ticket.boardingPoint} wide />}
          {ticket.operatorName && <Field label="Bus company" value={ticket.operatorName} />}
          {ticket.bus && <Field label="Bus" value={[ticket.bus.name, ticket.bus.registration].filter(Boolean).join(" · ")} />}
          <Field label="Fare" value={ticket.farePaid ? "Paid" : "Pay the conductor in cash"} wide />
        </dl>
      </article>

      <div className="mt-4 flex flex-wrap justify-center gap-3 print:hidden">
        {ticket.state === "unconfirmed" && (
          <Link href={`/payment?bookingId=${encodeURIComponent(ticket.bookingId)}`} className="inline-flex min-h-11 items-center rounded-xl bg-orange px-5 text-sm font-semibold text-white">
            Pay the booking fee
          </Link>
        )}
        {usable && (
          <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-navy">
            Save or print
          </button>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-slate-500 print:hidden">
        Tip: take a screenshot of this ticket so you can show it without internet.
      </p>
    </main>
  );
}
