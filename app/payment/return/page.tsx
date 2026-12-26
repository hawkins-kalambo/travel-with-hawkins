"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { generateReceiptPdfBlob, type PaymentReceiptRecord } from "@/lib/receiptGenerator";
import { formatMwk } from "@/lib/currency";
import { formatTripDate } from "@/lib/tripSearch";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import JourneyBand from "../../components/booking/JourneyBand";
import TripTicket, { TicketField, TripLine } from "../../components/booking/TripTicket";
import styles from "../../components/booking/booking.module.css";
import { panel, panelTitle, primaryButton, secondaryButton } from "../../components/booking/styles";
import { IconCheck, IconDownload, IconWhatsApp } from "../../components/Icon";

type StatusOutcome = "checking" | "paid" | "pending" | "failed" | "error";

type PaymentSummary = {
  paymentType?: string;
  destination?: string;
  travelDate?: string;
  amount?: number;
  receiptNumber?: string;
};

const POLL_INTERVAL_MS = 4000;
const MAX_POLLS = 5;

function ReturnContent() {
  const searchParams = useSearchParams();
  const txRef = searchParams.get("tx_ref") || "";

  const [outcome, setOutcome] = useState<StatusOutcome>(txRef ? "checking" : "error");
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState<string>("receipt.pdf");
  const downloadedRef = useRef(false);
  const pollCountRef = useRef(0);

  useEffect(() => {
    if (!txRef) return;

    let cancelled = false;

    const checkStatus = async () => {
      try {
        const res = await fetch("/api/payments/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txRef }),
        });
        const result = await res.json();

        if (cancelled) return;

        if (!result?.success) {
          setOutcome("error");
          return;
        }

        if (result.status === "paid") {
          setBookingId(result.bookingId || null);

          const receipt = result.receipt as PaymentReceiptRecord | null | undefined;
          setSummary({
            paymentType: result.paymentType,
            destination: receipt?.destination,
            travelDate: receipt?.travelDate,
            amount: receipt?.receiptAmount,
            receiptNumber: receipt?.receiptNumber,
          });

          if (receipt && !downloadedRef.current) {
            downloadedRef.current = true;
            try {
              const pdfBlob = generateReceiptPdfBlob(receipt);
              const url = URL.createObjectURL(pdfBlob);
              const filename = `${receipt.receiptNumber || receipt.bookingId || "receipt"}.pdf`;
              setReceiptUrl(url);
              setReceiptName(filename);
              // Deliberately not auto-triggering a download here. A
              // programmatic click on a blob: URL isn't reliably treated as
              // a download on mobile Safari and in-app webviews (WhatsApp,
              // Facebook) — instead the browser navigates the tab to the
              // blob URL, which those webviews can't render, so the "Payment
              // confirmed" message flashes and the tab goes blank right
              // after. The receipt is shown inline below with a manual
              // download button instead.
            } catch (e) {
              console.error("Receipt generation failed", e);
            }
          }

          setOutcome("paid");
          return;
        }

        if (result.status === "pending") {
          pollCountRef.current += 1;
          if (pollCountRef.current >= MAX_POLLS) {
            setOutcome("pending");
            return;
          }
          setTimeout(checkStatus, POLL_INTERVAL_MS);
          return;
        }

        setOutcome("failed");
      } catch {
        if (!cancelled) setOutcome("error");
      }
    };

    checkStatus();

    return () => {
      cancelled = true;
    };
  }, [txRef]);

  useEffect(() => {
    return () => {
      if (receiptUrl) URL.revokeObjectURL(receiptUrl);
    };
  }, [receiptUrl]);

  const paidFee = summary?.paymentType === "booking_fee";
  const bookingHref = bookingId ? `/payment?bookingId=${encodeURIComponent(bookingId)}` : "/payment";
  const [from, to] = String(summary?.destination ?? "").split(" - ");
  const heading = {
    checking: ["Checking your payment", "This takes a few seconds. Please keep this page open."],
    paid: [paidFee ? "Your seat is confirmed" : "Your fare is paid", paidFee ? "Your ticket is on its way by SMS." : "Nothing left to pay. See you on board."],
    pending: ["Still being confirmed", "Your payment is taking longer than usual."],
    failed: ["Payment not completed", "We could not confirm this payment."],
    error: ["Payment not completed", "We could not confirm this payment."],
  }[outcome];
  const help = (
    <a href={buildWhatsAppLink(`Hello Travel With Hawkins, I need help with a payment.${bookingId ? ` Booking ${bookingId}.` : ""}`)} target="_blank" rel="noopener noreferrer" className={`${secondaryButton} mt-2.5 w-full`}>
      <IconWhatsApp className="h-5 w-5 text-[#168C4B]" />
      Get help on WhatsApp
    </a>
  );

  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight">
      <JourneyBand step={outcome === "paid" ? 4 : 3} title={heading[0]} subtitle={heading[1]} />
      <div className="mx-auto grid max-w-xl gap-4 px-4 pt-4 sm:px-8 lg:pt-8">
        {outcome === "checking" && (
          <section className={`${panel} flex items-center gap-4`} role="status">
            <span className="h-9 w-9 flex-none animate-spin rounded-full border-4 border-[#dce4f1] border-t-orange" />
            <p className="text-[15px] leading-relaxed">We are checking with PayChangu, our payment provider.</p>
          </section>
        )}

        {outcome === "paid" && (
          <>
            <div className={styles.arrive}>
              <TripTicket
                corner={
                  <p className="flex items-center gap-2 text-[15px] font-bold text-[#0f6b38]">
                    <span className={`grid h-7 w-7 place-items-center rounded-full bg-[#168C4B] text-white ${styles.tick}`}><IconCheck className="h-4 w-4" /></span>
                    Payment received
                  </p>
                }
                top={summary?.destination ? <TripLine from={from || summary.destination} to={to || from} departs={null} /> : <p className="text-2xl font-extrabold text-navy">Thank you</p>}
              >
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                  {summary?.amount != null && <TicketField label={paidFee ? "Booking fee paid" : "Fare paid"} value={formatMwk(summary.amount)} />}
                  {summary?.travelDate && <TicketField label="Date" value={formatTripDate(summary.travelDate.slice(0, 10)) || summary.travelDate} />}
                  {bookingId && <TicketField label="Booking ID" value={bookingId} />}
                  {summary?.receiptNumber && <TicketField label="Receipt" value={summary.receiptNumber} />}
                </dl>
              </TripTicket>
            </div>

            <section className={panel}>
              {bookingId && paidFee ? (
                <>
                  <h2 className={panelTitle}>One thing left: the bus fare</h2>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Pay it online now, or give it to the conductor in cash when you board.</p>
                  <Link href={bookingHref} className={`${primaryButton} mt-5 w-full`}>See my ticket and fare</Link>
                </>
              ) : (
                <>
                  <h2 className={panelTitle}>You are ready to travel</h2>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Show the QR code on your ticket to the conductor when you board.</p>
                  <Link href={bookingHref} className={`${primaryButton} mt-5 w-full`}>Open my booking</Link>
                </>
              )}
              {receiptUrl && (
                <a href={receiptUrl} download={receiptName} target="_blank" rel="noopener noreferrer" className={`${secondaryButton} mt-2.5 w-full`}>
                  <IconDownload className="h-5 w-5" />
                  Download receipt
                </a>
              )}
            </section>
          </>
        )}

        {outcome === "pending" && (
          <section className={panel}>
            <p className="text-[15px] leading-relaxed">You do not need to pay again. Wait a few minutes, then open Find my booking to see if it went through.</p>
            <Link href="/payment" className={`${primaryButton} mt-5 w-full`}>Find my booking</Link>
            {help}
          </section>
        )}

        {(outcome === "failed" || outcome === "error") && (
          <section className={panel}>
            <p className="text-[15px] leading-relaxed">
              <b>Did money leave your account?</b> Message us with your booking ID before you try again, so you do not pay twice.
            </p>
            <p className="mt-2 text-[15px] leading-relaxed">If no money left, you can try again from Find my booking.</p>
            <Link href="/payment" className={`${primaryButton} mt-5 w-full`}>Find my booking</Link>
            {help}
          </section>
        )}
      </div>
    </main>
  );
}

export default function PaymentReturnPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-100 border-t-navy" />
        </div>
      }
    >
      <ReturnContent />
    </Suspense>
  );
}
