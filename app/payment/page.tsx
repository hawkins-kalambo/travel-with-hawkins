"use client";

import { NEVER_ASK_RULE } from "@/lib/bookingPolicy";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatMwk } from "@/lib/currency";
import { generateReceiptPdfBlob } from "@/lib/receiptGenerator";
import type { BookingRecord } from "@/lib/bookingTypes";
import { formatTripDate, LAST_BOOKING_KEY } from "@/lib/tripSearch";
import JourneyBand from "../components/booking/JourneyBand";
import PaymentMethods from "../components/booking/PaymentMethods";
import TripTicket, { TicketField, TripLine } from "../components/booking/TripTicket";
import { panel, panelTitle, primaryButton, secondaryButton } from "../components/booking/styles";
import { IconCheck, IconChevronRight, IconClock, IconDownload, IconShield, IconTicket } from "../components/Icon";

const TONES: Record<string, string> = {
  Cancelled: "bg-red-50 text-red-800",
  Expired: "bg-red-50 text-red-800",
  Completed: "bg-[#e4ecf7] text-navy",
};

const when = (iso: string | undefined) =>
  iso && !Number.isNaN(Date.parse(iso))
    ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" })
    : null;

function PaymentContent() {
  const searchParams = useSearchParams();

  const [bookingId, setBookingId] = useState("");
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BookingRecord | null>(null);

  const [payingFee, setPayingFee] = useState(false);
  const [payError, setPayError] = useState("");
  const [payingFare, setPayingFare] = useState(false);
  const [fareError, setFareError] = useState("");
  const [selectingCash, setSelectingCash] = useState(false);
  const [cashError, setCashError] = useState("");


  const handleSearch = () => runSearch(bookingId, contact);

  async function runSearch(idValue: string, contactValue: string) {
    setError("");
    setResult(null);
    if (!idValue.trim()) return setError("Please enter a Booking ID.");
    if (!contactValue.trim()) return setError("Please enter the email or phone number used when booking.");
    setLoading(true);
    try {
      const res = await fetch("/api/track-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: idValue.trim(), contact: contactValue.trim() }),
      });
      const json = await res.json();
      if (json?.success && json.booking) setResult(json.booking);
      else setError(String(json?.error || "Booking not found."));
    } catch {
      setError("Network error. Please try again.");
    }
    setLoading(false);
  }

  useEffect(() => {
    const prefillTimer = window.setTimeout(() => {
      const prefill = searchParams.get("bookingId");
      if (!prefill) return;
      setBookingId(prefill);
      // Coming straight from checkout in this tab: the phone number used is
      // remembered for this session, so the booking opens without retyping.
      try {
        const last = JSON.parse(sessionStorage.getItem(LAST_BOOKING_KEY) || "null") as { bookingId?: string; contact?: string } | null;
        if (last?.bookingId === prefill && last.contact) {
          setContact(last.contact);
          void runSearch(prefill, last.contact);
        }
      } catch {}
    }, 0);

    return () => window.clearTimeout(prefillTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePayBookingFee = async () => {
    setPayError("");
    setPayingFee(true);
    try {
      const res = await fetch("/api/payments/booking-fee/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: bookingId.trim(), contact: contact.trim() }),
      });
      const json = await res.json();
      if (json?.success && json.checkoutUrl) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      setPayError(String(json?.error || "Payment could not be started right now. Please try again shortly."));
    } catch {
      setPayError("Network error. Please check your connection and try again.");
    }
    setPayingFee(false);
  };

  const handlePayFareOnline = async () => {
    setFareError("");
    setPayingFare(true);
    try {
      const res = await fetch("/api/payments/fare/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: bookingId.trim(), contact: contact.trim() }),
      });
      const json = await res.json();
      if (json?.success && json.checkoutUrl) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      setFareError(String(json?.error || "Payment could not be started right now. Please try again shortly."));
    } catch {
      setFareError("Network error. Please check your connection and try again.");
    }
    setPayingFare(false);
  };

  const handleSelectCashFare = async () => {
    setCashError("");
    setSelectingCash(true);
    try {
      const res = await fetch("/api/payments/fare/select-cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: bookingId.trim(), contact: contact.trim() }),
      });
      const json = await res.json();
      if (json?.success) {
        await handleSearch();
        return;
      }
      setCashError(String(json?.error || "Could not save your choice right now. Please try again shortly."));
    } catch {
      setCashError("Network error. Please check your connection and try again.");
    }
    setSelectingCash(false);
  };

  const handleDownloadReceipt = (paymentType: "booking_fee" | "transport_fare") => {
    if (!result) return;
    const displayFare =
      typeof result.fare === "number" && Number.isFinite(result.fare) && result.fare > 0 ? result.fare : undefined;

    const receiptBooking: BookingRecord = {
      ...result,
      fare: displayFare,
      paymentStatus: paymentType === "booking_fee" ? "Booking Fee Paid" : "Transport Fare Paid",
      paymentConfirmedAt: paymentType === "booking_fee" ? result.bookingFeePaidAt : result.farePaidAt,
    };

    try {
      const pdfBlob = generateReceiptPdfBlob(receiptBooking);
      const url = URL.createObjectURL(pdfBlob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${result.receiptNumber || result.bookingId || "receipt"}.pdf`;
      // target="_blank" so mobile Safari / in-app webviews that ignore the
      // download attribute open the PDF in a new tab instead of navigating
      // this page away to an unrenderable blob: URL (see app/payment/return
      // for the full incident this pattern caused).
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Receipt generation failed", err);
    }
  };

  // A booking stores the fare for one seat.
  const displayFare =
    result && typeof result.fare === "number" && Number.isFinite(result.fare) && result.fare > 0 ? result.fare * Math.max(1, Number(result.seats) || 1) : undefined;
  const feeSettled = result?.bookingFeeStatus === "paid";
  const fareStatus = String(result?.fareStatus || "unpaid");
  const fareSettled = fareStatus === "paid" || fareStatus === "cash_collected";

  const over = ["Cancelled", "Expired"].includes(String(result?.status));
  const feeDue = Boolean(result && !over && !feeSettled && result.bookingFeeAmount != null && result.bookingFeeAmount > 0);
  const [from, to] = String(result?.destination ?? "").split(" - ");
  const seatCount = Math.max(1, Number(result?.seats) || 1);
  const holdUntil = feeDue ? when(result?.bookingExpiresAt) : null;
  const statusText = over ? String(result?.status) : feeDue ? "Not paid yet" : fareSettled ? "All paid" : feeSettled ? "Seat confirmed" : String(result?.status || "Booked");

  const alert = (message: string) => message && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-semibold text-red-700">{message}</p>;

  if (!result) {
    return (
      <main className="min-h-screen bg-off-white pb-16 text-navy-midnight">
        <JourneyBand title="Find my booking" subtitle="See your ticket, or pay. No account needed." />
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pt-4 sm:px-8 lg:grid-cols-[1fr_340px] lg:items-start lg:gap-8 lg:pt-8">
          <form
            className={panel}
            onSubmit={(event) => {
              event.preventDefault();
              void handleSearch();
            }}
          >
            <label className="block text-sm font-semibold text-slate-700">
              <span className="mb-1.5 block">Booking ID</span>
              <input className="template-input uppercase placeholder:normal-case" autoComplete="off" autoCapitalize="characters" placeholder="Starts with BK or TWH" value={bookingId} onChange={(e) => setBookingId(e.target.value)} />
            </label>
            <p className="mt-1.5 text-sm text-slate-text">It is in the SMS we sent when you booked.</p>
            <label className="mt-4 block text-sm font-semibold text-slate-700">
              <span className="mb-1.5 block">Phone number or email you booked with</span>
              <input className="template-input" autoComplete="tel" placeholder="0991 234 567" value={contact} onChange={(e) => setContact(e.target.value)} />
            </label>
            {alert(error)}
            <button type="submit" disabled={loading} className={`${primaryButton} mt-5 w-full`}>
              {loading ? "Looking…" : "Find my booking"}
            </button>
          </form>

          <div className="grid gap-4">
            <section className={panel}>
              <h2 className={panelTitle}>Not booked yet?</h2>
              <p className="mt-1 text-[15px] leading-relaxed text-slate-text">Choose a bus and a seat, then pay a small fee to hold it.</p>
              <Link href="/trips" className={`${secondaryButton} mt-4 w-full`}>Find a bus</Link>
            </section>
            <p className="flex gap-2 px-1 text-sm leading-relaxed text-slate-text">
              <IconShield className="mt-0.5 h-4 w-4 flex-none text-navy" />
              <span>
                {NEVER_ASK_RULE} <Link href="/refunds" className="font-semibold text-navy underline underline-offset-2">Refunds and safety</Link>
              </span>
            </p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight">
      <JourneyBand
        step={over ? undefined : feeDue ? 3 : 4}
        title={over ? (result.status === "Expired" ? "This booking has expired" : "This booking was cancelled") : feeDue ? "Pay to confirm your seat" : "You have a seat"}
        subtitle={`Booking ${result.bookingId}`}
      />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pt-4 sm:px-8 lg:grid-cols-[1fr_390px] lg:items-start lg:gap-8 lg:pt-8">
        <div className="grid gap-4">
          {result.ticketCode && !over && (
            <Link href={`/t/${result.ticketCode}`} className="flex min-h-20 items-center gap-4 rounded-[20px] bg-navy px-5 py-4 text-white transition hover:bg-navy-midnight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange">
              <span className="grid h-12 w-12 flex-none place-items-center rounded-xl bg-orange text-navy-midnight"><IconTicket className="h-6 w-6" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-extrabold leading-tight">Open my ticket</span>
                <span className="mt-0.5 block text-sm leading-snug text-white/85">Show its QR code to the conductor when you board.</span>
              </span>
              <IconChevronRight className="h-5 w-5 flex-none" />
            </Link>
          )}

          {feeDue && (
            <section className={panel}>
              <p className="text-sm text-slate-text">Booking fee{seatCount > 1 ? ` for ${seatCount} seats` : ""}</p>
              <p className="text-[40px] font-extrabold leading-none tracking-[-0.035em] text-navy">{formatMwk(result.bookingFeeAmount!)}</p>
              {holdUntil && (
                <p className="mt-4 flex items-center gap-2.5 rounded-xl bg-orange-soft px-3.5 py-3 text-[15px] font-semibold leading-snug text-orange-text">
                  <IconClock className="h-5 w-5 flex-none" />
                  <span>We hold your seat until {holdUntil}</span>
                </p>
              )}
              {alert(payError)}
              <button type="button" onClick={handlePayBookingFee} disabled={payingFee} className={`${primaryButton} mt-5 w-full`}>
                {payingFee ? "Opening payment…" : `Pay ${formatMwk(result.bookingFeeAmount!)}`}
              </button>
              <PaymentMethods />
            </section>
          )}

          {!over && feeSettled && !fareSettled && (
            <section className={panel}>
              <p className="text-sm text-slate-text">Bus fare{seatCount > 1 ? ` for ${seatCount} seats` : ""}</p>
              <p className="text-[40px] font-extrabold leading-none tracking-[-0.035em] text-navy">{displayFare != null ? formatMwk(displayFare) : "By SMS"}</p>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-text">
                {fareStatus === "cash_selected" ? "You chose to pay the conductor in cash when you board. You can still pay online instead." : "Pay online now, or give it to the conductor in cash when you board."}
              </p>
              {alert(fareError || cashError)}
              <button type="button" onClick={handlePayFareOnline} disabled={payingFare || selectingCash} className={`${fareStatus === "cash_selected" ? secondaryButton : primaryButton} mt-5 w-full`}>
                {payingFare ? "Opening payment…" : "Pay the fare online"}
              </button>
              {fareStatus !== "cash_selected" && (
                <button type="button" onClick={handleSelectCashFare} disabled={payingFare || selectingCash} className={`${secondaryButton} mt-2.5 w-full`}>
                  {selectingCash ? "Saving…" : "I will pay in cash"}
                </button>
              )}
              <PaymentMethods />
            </section>
          )}

          {fareSettled && (
            <section className={`${panel} flex flex-wrap items-center justify-between gap-4`}>
              <div>
                <p className="flex items-center gap-2 text-[15px] font-bold text-[#0f6b38]">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-[#168C4B] text-white"><IconCheck className="h-3.5 w-3.5" /></span>
                  Bus fare paid
                </p>
                <p className="mt-2 text-2xl font-extrabold leading-none tracking-[-0.02em]">{displayFare != null ? formatMwk(displayFare) : ""}</p>
              </div>
              <button type="button" onClick={() => handleDownloadReceipt("transport_fare")} className={`${secondaryButton} w-full sm:w-auto`}>
                <IconDownload className="h-5 w-5" />
                Download receipt
              </button>
            </section>
          )}

          {over && (
            <section className={panel}>
              <p className="text-[15px] leading-relaxed">
                {result.status === "Expired" ? "The booking fee was not paid in time, so the seat was given back. You can book again if there are seats left." : "This booking can no longer be used to travel. If you paid the fare, our refund rules explain what you get back."}
              </p>
              <Link href="/trips" className={`${primaryButton} mt-5 w-full`}>Find another bus</Link>
              <Link href="/refunds" className="mt-1 grid min-h-11 place-items-center text-sm font-semibold text-navy underline underline-offset-4">Refund rules</Link>
            </section>
          )}
        </div>

        <div className="grid gap-3">
          <TripTicket
            corner={<span className={`rounded-full px-3 py-1 text-[13px] font-bold ${TONES[String(result.status)] ?? (feeDue ? "bg-orange-soft text-orange-text" : "bg-[#e6f4ec] text-[#0f6b38]")}`}>{statusText}</span>}
            top={<TripLine from={from || "Start"} to={to || from || "Destination"} departs={null} />}
          >
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <TicketField label="Date" value={result.travelDate ? formatTripDate(result.travelDate.slice(0, 10)) || result.travelDate : null} />
              <TicketField label={seatCount === 1 ? "Seat" : "Seats"} value={`${seatCount} seat${seatCount === 1 ? "" : "s"}`} />
              <TicketField label="Passenger" value={result.name} />
              <TicketField label="Gets on at" value={result.pickup} empty="Confirmed by SMS" />
            </dl>
          </TripTicket>
          <button type="button" onClick={() => setResult(null)} className="min-h-11 text-sm font-semibold text-navy underline underline-offset-4">
            Find another booking
          </button>
        </div>
      </div>
    </main>
  );
}

export default function PaymentPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-100 border-t-navy" />
        </div>
      }
    >
      <PaymentContent />
    </Suspense>
  );
}
