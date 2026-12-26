"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Check, Copy, MessageCircle, Phone } from "lucide-react";
import { bookingNext, bookingState, fareIsPaid, fareTotal, isGone, seatIsPaid } from "@/lib/adminBooking";
import { canConfirmCashFare, canRecordManualFarePayment } from "@/lib/adminBookingFareActions";
import { bookingRoute } from "@/lib/adminBookingGroups";
import { firstNameOf, shortPlace, whatsAppLink } from "@/lib/ambassadorEarnings";
import { authFetch } from "@/lib/auth";
import { canRescheduleJourney, getAllowedJourneyTransitions } from "@/lib/bookingLifecycle";
import type { BookingRecord } from "@/lib/bookingTypes";
import { formatMwk } from "@/lib/currency";
import { fieldInput, fieldLabel } from "@/app/components/booking/styles";
import { Ask, Choice, count, dayName, daysFromNow, longDay, Panel, Say, smallNavy, smallPlain, smallRed, Tag, textLink, today, Waiting, type Tone } from "@/app/components/portal/look";
import { send } from "@/app/components/portal/send";
import { useAdmin } from "@/app/admin/_components/AdminProvider";
import PageTop from "@/app/admin/_components/PageTop";

type Bus = { id: string; travelDate: string; time: string | null; bus: string | null; stopped: boolean; free: number };
type Data = {
  booking: BookingRecord & { bookingSource: string | null; boardedAt: string | null; serviceType: string | null };
  seatNumbers: string[];
  getsOn: string | null;
  getsOff: string | null;
  company: { id: string; name: string; test: boolean } | null;
  university: string | null;
  trip: { time: string | null; status: string; bus: string | null } | null;
  payments: { id: string; what: string; how: string | null; status: string; amount: number; reference: string | null; at: string; refundedAt: string | null; problem: string | null }[];
  history: { id: string; what: string; who: string | null; reason: string | null; at: string }[];
  moved: number;
  ambassador: { name: string; code: string; amount: number; status: string | null } | null;
  moves: { buses: Bus[]; anyDay: boolean };
  payLink: string;
};
type Asking = "cancel" | "pay" | "cash" | "price" | "move" | "delete" | { status: string };
type Method = "cash" | "bank_transfer" | "manual_adjustment";

const STEP: Record<string, { button: string; question: string; note: string }> = {
  Confirmed: { button: "Confirm it", question: "Confirm this booking?", note: "Do this only when you are sure they travel. The booking fee stays marked as not paid." },
  Boarding: { button: "Boarding now", question: "Are they boarding?", note: "This marks this traveller as boarding." },
  Departed: { button: "They have left", question: "Have they left?", note: "This marks this traveller as on the road." },
  Arrived: { button: "They have arrived", question: "Have they arrived?", note: "This marks this traveller as arrived." },
  Completed: { button: "Finish it", question: "Finish this booking?", note: "Nothing more can change after this. They may be asked how the trip was." },
};
const HOW: Record<string, string> = { paychangu: "Online", cash: "Cash", bank_transfer: "Bank transfer", manual_adjustment: "Written down by the team", manual: "Written down by the team" };
const PAYMENT_STATE: Record<string, { tone: Tone; text: string }> = { paid: { tone: "good", text: "Paid" }, failed: { tone: "bad", text: "Failed" }, initialized: { tone: "plain", text: "Not finished" }, processing: { tone: "wait", text: "In progress" }, refunded: { tone: "plain", text: "Paid back" }, cancelled: { tone: "plain", text: "Stopped" } };
const moment = (iso: string) => new Date(/Z|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`).toLocaleString("en-GB", { timeZone: "Africa/Blantyre", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "");

function Facts({ rows }: { rows: [string, string | null | undefined | false][] }) {
  return <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">{rows.filter((row): row is [string, string] => Boolean(row[1])).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-sm text-slate-text">{label}</dt><dd className="text-base font-semibold leading-snug [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>;
}

/** Everything about one booking, and everything the team may do with it. */
export default function AdminBookingPage() {
  const id = decodeURIComponent(String(useParams<{ bookingId: string }>().bookingId));
  const router = useRouter();
  const { role, viewer } = useAdmin();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState("");
  // What is typed in the open question.
  const [method, setMethod] = useState<Method>("cash");
  const [words, setWords] = useState("");
  const [note, setNote] = useState("");
  const [target, setTarget] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch(`/api/admin/bookings/${encodeURIComponent(id)}`, { cache: "no-store" })).json();
      if (result.success) { setData(result); setError(""); } else setError(result.error || "We could not load this booking.");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, [id]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const back = { href: "/admin/bookings", label: "All bookings" };
  if (!data) return <><PageTop title="Booking" back={back} />{error ? <Say tone="bad">{error}</Say> : <Panel><Waiting>Loading the booking</Waiting></Panel>}</>;

  const { booking, company, trip, payments, history, ambassador, moves } = data;
  const now = today();
  const road = bookingRoute(booking);
  const state = bookingState(booking, now);
  const next = bookingNext(booking, now);
  const seats = booking.seats || 1;
  const paid = seatIsPaid(booking);
  const farePaid = fareIsPaid(booking);
  const fare = fareTotal(booking);
  const day = booking.travelDate?.slice(0, 10) ?? "";
  const mayMove = !viewer && canRescheduleJourney(booking.status) && !isGone(booking) && state.text !== "Not paid in time" && !booking.boardedAt && booking.serviceType === "intercity";
  const steps = viewer ? [] : getAllowedJourneyTransitions(booking.status).filter((status) => STEP[status] && !(status === "Confirmed" && state.text === "Not paid in time") && !(status !== "Confirmed" && status !== "Completed" && daysFromNow(day || now) > 1));
  const mayCancel = !viewer && getAllowedJourneyTransitions(booking.status).includes("Cancelled");
  const mayPrice = !viewer && !isGone(booking) && !farePaid && booking.paymentMode !== "full_upfront" && fare === 0;
  const tripKey = booking.departureId ?? null;
  const chat = whatsAppLink(!paid && !isGone(booking) && state.text !== "Not paid in time" ? `Hello ${firstNameOf(booking.name ?? "")}, this is Travel with Hawkins. Your booking ${id} is waiting for payment. You can pay here: ${data.payLink}` : `Hello ${firstNameOf(booking.name ?? "")}, this is Travel with Hawkins about your booking ${id}.`, booking.phone);

  const ask = (question: Asking) => {
    setProblem("");
    setMessage("");
    setError("");
    setWords("");
    setNote("");
    setTarget("");
    setMethod(booking.fareStatus === "cash_selected" || role === "university_admin" ? "cash" : "bank_transfer");
    setAsking(question);
  };
  const finish = async (text: string) => {
    setAsking(null);
    setMessage(text);
    await load();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const answer = async (reason: string) => {
    if (!asking) return;
    setProblem("");
    const url = "/api/admin/bookings";
    if (asking === "cancel") {
      const sent = await send(url, "PATCH", { bookingId: id, status: "Cancelled", cancellationReason: reason });
      return sent.ok ? finish(`The booking is cancelled, and we told ${booking.name || "the traveller"} why.`) : setProblem(sent.error);
    }
    if (asking === "delete") {
      const sent = await send(url, "DELETE", { bookingId: id });
      return sent.ok ? router.push("/admin/bookings") : setProblem(sent.error);
    }
    if (asking === "cash") {
      const sent = await send("/api/payments/fare/confirm-cash", "POST", { bookingId: id });
      return sent.ok ? finish("The cash fare is marked as collected.") : setProblem(sent.error);
    }
    if (asking === "pay") {
      const sent = await send("/api/payments/fare/record-manual", "POST", { bookingId: id, paymentMethod: method, reference: words.trim(), notes: note.trim() });
      return sent.ok ? finish("The fare is marked as paid.") : setProblem(sent.error);
    }
    if (asking === "price") {
      const sent = await send(url, "PATCH", { bookingId: id, fare: Number(words) });
      return sent.ok ? finish(`The fare is ${formatMwk(Number(words))} for each seat.`) : setProblem(sent.error);
    }
    if (asking === "move") {
      const isDate = /^\d{4}-\d{2}-\d{2}$/.test(target);
      const sent = booking.departureId ? await send(`${url}/${encodeURIComponent(id)}`, "PATCH", isDate ? { travelDate: target } : { departureId: target }) : await send(url, "PATCH", { bookingId: id, travelDate: target });
      return sent.ok ? finish(`${booking.name || "The traveller"} is moved, and we told them.`) : setProblem(sent.error);
    }
    const sent = await send(url, "PATCH", { bookingId: id, status: asking.status });
    return sent.ok ? finish("Saved.") : setProblem(sent.error);
  };
  const receipt = async (type: "booking_fee" | "transport_fare") => {
    setBusy(type);
    setError("");
    try {
      const response = await authFetch(`/api/payments/receipt?bookingId=${encodeURIComponent(id)}&paymentType=${type}`);
      if (!response.ok) setError((await response.json().catch(() => null))?.error || "We could not make the receipt.");
      else {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = `${id}-${type === "booking_fee" ? "booking-fee" : "fare"}.pdf`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setError("We could not reach the server.");
    }
    setBusy("");
  };
  const email = async (type: "booking_fee" | "transport_fare") => {
    setBusy(`mail-${type}`);
    setError("");
    setMessage("");
    const sent = await send("/api/payments/send-receipt", "POST", { bookingId: id, paymentType: type });
    if (sent.ok) setMessage(`The receipt is on its way to ${booking.email}.`); else setError(sent.error);
    setBusy("");
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(id); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* The number is on the page. */ }
  };

  const money = (label: string, amount: number, how: { tone: Tone; text: string }, type: "booking_fee" | "transport_fare", settled: boolean, extra?: string) => (
    <div className="border-t border-[#e6ebf3] py-3.5 first:border-0">
      <div className="flex items-center justify-between gap-4"><p className="min-w-0 text-base font-bold leading-snug">{label}{extra && <span className="block text-sm font-normal text-slate-text">{extra}</span>}</p><p className="flex flex-none flex-col items-end gap-1"><span className="text-lg font-extrabold leading-none tabular-nums text-navy">{amount ? formatMwk(amount) : "No price yet"}</span><Tag tone={how.tone}>{how.text}</Tag></p></div>
      {settled && !viewer && <div className="flex flex-wrap gap-x-5"><button type="button" disabled={busy !== ""} onClick={() => void receipt(type)} className={textLink}>{busy === type ? "One moment" : "Receipt"}</button>{booking.email && <button type="button" disabled={busy !== ""} onClick={() => void email(type)} className={textLink}>{busy === `mail-${type}` ? "Sending" : "Email the receipt"}</button>}</div>}
    </div>
  );
  const fareState: { tone: Tone; text: string } = farePaid ? { tone: "good", text: booking.fareStatus === "cash_collected" ? "Paid in cash" : "Paid" } : booking.fareStatus === "refunded" ? { tone: "plain", text: "Paid back" } : booking.fareStatus === "cash_selected" ? { tone: "wait", text: "Pays in cash" } : booking.fareStatus === "failed" ? { tone: "bad", text: "Payment failed" } : isGone(booking) ? { tone: "plain", text: "Not paid" } : { tone: "wait", text: "Not paid yet" };
  const feeState: { tone: Tone; text: string } = booking.bookingFeeStatus === "paid" ? { tone: "good", text: "Paid" } : booking.bookingFeeStatus === "refunded" || booking.bookingFeeStatus === "partially_refunded" ? { tone: "plain", text: "Paid back" } : booking.bookingFeeStatus === "failed" ? { tone: "bad", text: "Payment failed" } : isGone(booking) || state.text === "Not paid in time" ? { tone: "plain", text: "Not paid" } : { tone: "wait", text: "Not paid yet" };
  const canSave = asking === "pay" ? method !== "bank_transfer" || words.trim().length > 0 : asking === "price" ? Number.isInteger(Number(words)) && Number(words) > 0 : asking === "move" ? Boolean(target) : true;
  const round = "inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-4 text-base font-extrabold transition focus-visible:outline-none focus-visible:ring-4";

  return (
    <>
      <PageTop back={back} title={booking.name || "Traveller"} note={<button type="button" onClick={() => void copy()} className="inline-flex min-h-8 items-center gap-2 font-semibold text-slate-text hover:text-navy">{id} {copied ? <><Check size={16} aria-hidden="true" /><span className="text-sm">Copied</span></> : <Copy size={16} aria-label="Copy the number" />}</button>} />
      {(error || message) && <div className="mb-4">{error ? <Say tone="bad">{error}</Say> : <Say tone="good">{message}</Say>}</div>}
      <div className="grid items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="contents xl:grid xl:min-w-0 xl:gap-6">
          <section className="order-1 overflow-hidden rounded-[20px] bg-navy text-white">
            <div className="p-5 sm:p-7">
              <Tag tone={state.tone}>{state.text}</Tag>
              <h2 className="mt-3 text-[24px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px]">{next.title}</h2>
              <p className="mt-1.5 text-base leading-relaxed text-[#dbe4f2]">{next.note}</p>
              {booking.phone && (
                <div className="mt-5 grid grid-cols-2 gap-2.5 sm:max-w-md">
                  <a href={`tel:${booking.phone}`} className={`${round} bg-orange text-navy-midnight hover:bg-orange-bright focus-visible:ring-white/50`}><Phone size={20} aria-hidden="true" /> Call</a>
                  <a href={chat} target="_blank" rel="noopener noreferrer" className={`${round} border-[1.5px] border-white/50 hover:bg-white/10 focus-visible:ring-orange`}><MessageCircle size={20} aria-hidden="true" /> WhatsApp</a>
                </div>
              )}
            </div>
            {!viewer && (steps.length > 0 || mayMove || mayCancel) && (
              <div className="flex flex-wrap gap-x-6 border-t border-white/15 px-5 py-1.5 sm:px-7">
                {steps.map((status) => <button key={status} type="button" onClick={() => ask({ status })} className="min-h-12 text-[15px] font-bold underline decoration-orange decoration-2 underline-offset-4">{STEP[status].button}</button>)}
                {mayMove && <button type="button" onClick={() => ask("move")} className="min-h-12 text-[15px] font-bold underline decoration-orange decoration-2 underline-offset-4">Move to another day</button>}
                {mayCancel && <button type="button" onClick={() => ask("cancel")} className="min-h-12 text-[15px] font-bold text-[#ffc2b8] underline decoration-[#ffc2b8]/60 decoration-2 underline-offset-4">Cancel</button>}
              </div>
            )}
          </section>

          <Panel title="The trip" className="order-3" action={tripKey ? <Link href={`/admin/trips/${encodeURIComponent(tripKey)}`} className={textLink}>Everyone on this bus</Link> : undefined}>
            <div className="mt-3 grid grid-cols-[14px_minmax(0,1fr)] gap-x-3.5">
              <span aria-hidden="true" className="relative row-span-2"><span className="absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border-[3.5px] border-navy bg-white" /><span className="absolute bottom-[26px] left-[6px] top-6 w-0.5 bg-[repeating-linear-gradient(#f56600_0_5px,transparent_5px_9px)]" /><span className="absolute bottom-1.5 left-0 h-3.5 w-3.5 rounded-full bg-orange" /></span>
              <p className="pb-4 text-lg font-extrabold leading-snug">{shortPlace(road.from || "Start")}{data.getsOn || booking.pickup ? <span className="block text-[15px] font-normal text-slate-text">Gets on at {data.getsOn ?? booking.pickup}</span> : null}</p>
              <p className="text-lg font-extrabold leading-snug">{shortPlace(road.to)}{data.getsOff && <span className="block text-[15px] font-normal text-slate-text">Gets off at {data.getsOff}</span>}</p>
            </div>
            <div className="mt-4 border-t border-[#e6ebf3] pt-1">
              <Facts rows={[["Day", day && `${dayName(day, true)}${daysFromNow(day) > 1 ? `, in ${daysFromNow(day)} days` : ""}`], ["Time", trip?.time ?? (booking.pickupAt ? moment(booking.pickupAt) : null)], ["Seats", data.seatNumbers.length ? `${seats}, ${data.seatNumbers.length === 1 ? "number" : "numbers"} ${data.seatNumbers.join(", ")}` : String(seats)], ["Bus", trip?.bus], ["Company", company ? `${company.name}${company.test ? " (test)" : ""}` : null], ["Flight", booking.flightNumber], ["On board since", booking.boardedAt ? moment(booking.boardedAt) : null], ["Moved before", data.moved ? count(data.moved, "time") : null]]} />
            </div>
          </Panel>

          <Panel title="The traveller" className="order-4">
            <Facts rows={[["Phone", booking.phone], ["Email", booking.email], ["Student number", booking.studentId], ["University", data.university], ["Home district", booking.homeDistrict], ["Booked", booking.createdAt ? moment(booking.createdAt) : null], ["Booked through", booking.bookingSource === "whatsapp" ? "WhatsApp" : booking.bookingSource === "web" ? "Website" : booking.bookingType]]} />
            {ambassador && <p className="mt-4 border-t border-[#e6ebf3] pt-3 text-[15px] leading-relaxed">Booked with the code of <span className="font-bold">{ambassador.name}</span>{ambassador.amount > 0 && `, who earns ${formatMwk(ambassador.amount)}`}. <Link href="/admin/commission-rates" className={textLink}>Ambassador pay</Link></p>}
          </Panel>
        </div>

        <div className="contents xl:grid xl:min-w-0 xl:gap-6">
          <Panel title="Money" className="order-2">
            <div className="mt-1">
              {booking.paymentMode !== "full_upfront" && money("Booking fee", booking.bookingFeeAmount ?? 0, feeState, "booking_fee", booking.bookingFeeStatus === "paid")}
              {money("Fare", fare, fareState, "transport_fare", farePaid, seats > 1 && booking.fare ? `${seats} seats, ${formatMwk(booking.fare)} each` : undefined)}
            </div>
            {!viewer && !isGone(booking) && (
              <div className="grid gap-2">
                {canConfirmCashFare(booking.bookingFeeStatus, booking.fareStatus) && <button type="button" onClick={() => ask("cash")} className={smallNavy}>The cash is collected</button>}
                {canRecordManualFarePayment(booking.bookingFeeStatus, booking.fareStatus) && booking.fareStatus !== "refunded" && fare > 0 && <button type="button" onClick={() => ask("pay")} className={smallPlain}>Write down a fare payment</button>}
                {mayPrice && <button type="button" onClick={() => ask("price")} className={smallNavy}>Set the fare</button>}
              </div>
            )}
            {booking.paymentNotes && <p className="mt-3 text-[15px] leading-relaxed text-[#43566a]">Note: {booking.paymentNotes}</p>}
            {payments.length > 0 && (
              <details className="mt-3 border-t border-[#e6ebf3]">
                <summary className="min-h-11 cursor-pointer py-3 text-[15px] font-bold text-slate-text">{count(payments.length, "payment attempt")}</summary>
                <ul className="divide-y divide-[#e6ebf3]">
                  {payments.map((payment) => { const how = PAYMENT_STATE[payment.refundedAt ? "refunded" : payment.status] ?? { tone: "plain" as const, text: payment.status }; return <li key={payment.id} className="flex items-center justify-between gap-3 py-2.5 text-[15px]"><span className="min-w-0"><span className="block font-bold">{payment.what === "booking_fee" ? "Booking fee" : "Fare"}, {formatMwk(payment.amount)}</span><span className="block text-sm leading-snug text-slate-text [overflow-wrap:anywhere]">{[HOW[payment.how ?? ""] ?? payment.how, moment(payment.at), payment.reference].filter(Boolean).join(", ")}</span></span><Tag tone={how.tone}>{how.text}</Tag></li>; })}
                </ul>
              </details>
            )}
          </Panel>
          <Panel title="What happened" className="order-5">
            <ol className="mt-3 grid">
              {[...history, ...(booking.createdAt ? [{ id: "made", what: "Booked", who: null, reason: null, at: booking.createdAt }] : [])].map((entry, index, all) => (
                <li key={entry.id} className="relative pb-4 pl-7 last:pb-0">
                  {index < all.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[5px] top-4 w-0.5 bg-[#dfe7f2]" />}
                  <span aria-hidden="true" className={`absolute left-0 top-1.5 h-3 w-3 rounded-full ${index === 0 ? "bg-orange" : "border-[3px] border-[#8da2c2] bg-white"}`} />
                  <p className="text-base font-semibold leading-snug">{entry.what}</p>
                  <p className="text-sm leading-snug text-slate-text">{[moment(entry.at), entry.who].filter(Boolean).join(", ")}</p>
                  {entry.reason && <p className="mt-0.5 text-[15px] leading-snug text-[#43566a]">{entry.reason}</p>}
                </li>
              ))}
            </ol>
            {role === "super_admin" && booking.status === "Cancelled" && <button type="button" onClick={() => ask("delete")} className={`${smallRed} mt-4`}>Delete this booking</button>}
          </Panel>
        </div>
      </div>

      {asking && (
        <Ask
          title={asking === "cancel" ? `Cancel ${booking.name || "this"}'s booking?` : asking === "delete" ? "Delete this booking for ever?" : asking === "cash" ? `Did they pay ${formatMwk(fare)} in cash?` : asking === "pay" ? `Fare of ${formatMwk(fare)}` : asking === "price" ? "What is the fare?" : asking === "move" ? "Which day will they travel?" : STEP[asking.status].question}
          yes={asking === "cancel" ? "Cancel the booking" : asking === "delete" ? "Delete it" : asking === "cash" ? "Yes, collected" : asking === "pay" ? "Mark as paid" : asking === "price" ? "Save the fare" : asking === "move" ? "Move them" : "Yes"}
          danger={asking === "cancel" || asking === "delete"}
          reason={asking === "cancel" ? { label: "Why? We send this to the traveller.", placeholder: "For example: you asked us to cancel" } : undefined}
          ready={canSave}
          onYes={answer}
          onClose={() => setAsking(null)}
        >
          {asking === "cancel" && (paid ? <><p>They have paid. The fare goes back if they cancel 24 hours or more before the trip. The booking fee goes back only when the bus company cancels.</p><p className="font-bold text-navy-midnight">You give the money back yourself, within 3 working days.</p></> : <p>Nothing is paid yet, so there is no money to give back.</p>)}
          {asking === "delete" && <p>The booking goes away and can&apos;t come back. The payments and the history stay.</p>}
          {asking === "cash" && <p>Only say yes when you, or the bus company, have the money.</p>}
          {asking === "pay" && (
            <div className="mt-1 grid gap-4 text-navy-midnight">
              <Choice label="How did they pay?" value={method} onChange={setMethod} options={[{ value: "cash", label: "Cash" }, { value: "bank_transfer", label: "Bank" }, ...(role === "university_admin" ? [] : [{ value: "manual_adjustment" as const, label: "Other" }])]} />
              <label><span className={fieldLabel}>{method === "bank_transfer" ? "Number of the bank transfer" : "Number of the payment, if there is one"}</span><input value={words} onChange={(event) => setWords(event.target.value)} maxLength={200} className={fieldInput} /></label>
              <label><span className={fieldLabel}>Note for the team, if you want</span><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} className={fieldInput} /></label>
            </div>
          )}
          {asking === "price" && <label className="mt-1 block text-navy-midnight"><span className={fieldLabel}>MWK for each seat</span><input autoFocus type="number" inputMode="numeric" min={1} value={words} onChange={(event) => setWords(event.target.value)} className={fieldInput} />{seats > 1 && Number(words) > 0 && <span className="mt-1.5 block text-sm text-slate-text">{formatMwk(Number(words) * seats)} for {seats} seats</span>}</label>}
          {asking === "move" && (
            <div className="mt-1 grid gap-3 text-navy-midnight">
              {data.moved > 0 && <p className="font-bold text-orange-text">They moved {data.moved === 1 ? "once" : `${data.moved} times`} already. We promise one change.</p>}
              {moves.buses.length > 0 && (
                <fieldset className="-mx-1 grid max-h-[38vh] gap-2 overflow-y-auto px-1 py-0.5">
                  <legend className="sr-only">Buses on this road</legend>
                  {moves.buses.map((bus) => (
                    <label key={bus.id} className={`flex min-h-[56px] items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-2 ${bus.free < seats ? "border-[#dfe7f2] text-[#7486a0]" : target === bus.id ? "border-navy bg-[#eef3fa]" : "cursor-pointer border-[#b9c5d8]"}`}>
                      <input type="radio" name="bus" disabled={bus.free < seats} checked={target === bus.id} onChange={() => setTarget(bus.id)} className="h-5 w-5 flex-none accent-[#0d2655]" />
                      <span className="min-w-0 flex-1 leading-snug"><span className="block text-base font-bold">{dayName(bus.travelDate)}{bus.time && `, ${bus.time}`}</span><span className="block text-sm">{[bus.bus, bus.stopped && "sales stopped"].filter(Boolean).join(", ")}</span></span>
                      <span className="flex-none text-[15px] font-bold tabular-nums">{bus.free < seats ? "Full" : `${bus.free} free`}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {(moves.anyDay || !booking.departureId) && <label><span className={fieldLabel}>{moves.buses.length ? "Or another day" : "New day"}</span><input type="date" min={now} value={/^\d{4}-/.test(target) && target.length === 10 ? target : ""} onChange={(event) => setTarget(event.target.value)} className={fieldInput} />{target.length === 10 && target !== day && <span className="mt-1.5 block text-sm text-slate-text">{longDay(target)}</span>}</label>}
              {!moves.buses.length && !moves.anyDay && booking.departureId && <p>No other bus on this road is on sale. The company must add one first.</p>}
              <p className="text-[15px] text-[#43566a]">We tell the traveller by SMS and email. The price stays the same.</p>
            </div>
          )}
          {typeof asking === "object" && <p>{STEP[asking.status].note}</p>}
          {problem && <Say tone="bad">{problem}</Say>}
        </Ask>
      )}
    </>
  );
}
