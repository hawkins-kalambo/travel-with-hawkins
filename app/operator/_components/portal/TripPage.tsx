"use client";

import { useCallback, useEffect, useState, type MouseEvent } from "react";
import { Phone } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { createCsvFromBookings } from "@/lib/csvUtils";
import { canTransitionJourneyStatus } from "@/lib/bookingLifecycle";
import type { BookingRecord } from "@/lib/bookingTypes";
import { fareDue } from "@/lib/tickets";
import JourneyBand from "@/app/components/booking/JourneyBand";
import { primaryButton } from "@/app/components/booking/styles";
import type { OfficeSeat } from "@/lib/officeSeats";
import { officePeople } from "@/lib/officePeople";
import { askAbout } from "./ask";
import { WithBand } from "./OperatorFrame";
import { Ask, BusFill, BusKey, count, dayName, daysFromNow, Panel, Say, smallPlain, smallRed, Tag, textLink, Waiting, type Tone } from "./look";

type Passenger = BookingRecord & { boardingStopId?: string | null; seatNumbers?: string[]; boardedAt?: string | null; office?: boolean };
type Manifest = {
  departure: { capacity: number; travelDate: string; departureTime: string | null; from: string; to: string; status: string | null; vehicle: { registrationNumber: string; displayName: string | null } | null };
  passengers: Passenger[];
  stops?: { id: string; label: string; time: string | null; seats: number }[];
  seatsFilled: number;
  office?: OfficeSeat[] | null;
};

// What the company marks for the whole bus. The server checks every move
// again with the same rules (PATCH /api/operators/manifest).
const MOVES = [
  { status: "Boarding", button: "Start boarding", question: "Start boarding?", note: "This marks everyone on this trip as boarding." },
  { status: "Departed", button: "The bus has left", question: "Has the bus left?", note: "This marks everyone on this trip as on the road." },
  { status: "Arrived", button: "The bus has arrived", question: "Has the bus arrived?", note: "This marks everyone on this trip as arrived." },
] as const;
type Move = (typeof MOVES)[number];
const ROAD = ["On sale", "Boarding", "On the road", "Arrived"] as const;

const gone = (p: Passenger) => p.status === "Cancelled" || p.status === "Expired";
const canCancel = (p: Passenger) => p.status === "Booked" || p.status === "Confirmed" || p.status === "Boarding";
const confirmed = (p: Passenger) => p.bookingFeeStatus === "paid" || p.paymentMode === "full_upfront" || p.fareStatus === "paid" || p.fareStatus === "cash_collected";

/** What this passenger still has to pay, in a word or two. */
export function payment(p: Passenger): { tone: Tone; text: string } {
  if (p.status === "Cancelled") return { tone: "bad", text: "Cancelled" };
  if (p.status === "Expired") return { tone: "plain", text: "Not paid in time" };
  if (!confirmed(p)) return { tone: "wait", text: "Seat not paid yet" };
  if (p.fareStatus === "paid") return { tone: "good", text: "Fare paid" };
  if (p.fareStatus === "cash_collected") return { tone: "good", text: "Paid in cash" };
  const due = fareDue({ fareStatus: p.fareStatus ?? "unpaid", fare: p.fare ?? 0, seats: p.seats ?? 1, paymentMode: p.paymentMode ?? null });
  return { tone: "plain", text: due ? `Collect ${formatMwk(due)}` : "Seat paid" };
}

function PassengerRow({ passenger: p, onCancel }: { passenger: Passenger; onCancel?: () => void }) {
  const pay = payment(p);
  return (
    <li className={`break-inside-avoid grid gap-x-4 gap-y-1 py-3.5 sm:grid-cols-[1.3fr_1fr_auto] sm:items-center print:grid-cols-[1.4fr_1fr_1fr] print:py-1.5 ${gone(p) ? "opacity-70" : ""}`}>
      <div className="min-w-0">
        <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">
          {p.name}
        </p>
        <p className="text-sm leading-snug text-slate-text">
          {p.seatNumbers?.length ? `Seat ${p.seatNumbers.join(", ")}` : count(p.seats ?? 1, "seat")}
          {p.journeyDestination ? `, to ${p.journeyDestination}` : ""}
          <span className="block">{p.office ? "Bought at your office" : p.bookingId}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {p.boardedAt && !gone(p) && <Tag tone="good">On board</Tag>}
        <Tag tone={pay.tone}>{pay.text}</Tag>
        {p.phone && <span className="hidden text-sm print:inline">{p.phone}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 print:hidden">
        {p.phone && !gone(p) && <a href={`tel:${p.phone}`} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><Phone size={17} aria-hidden="true" /> Call</a>}
        {p.bookingId && !p.office && <button type="button" onClick={() => askAbout({ kind: "booking", id: p.bookingId!, label: `${p.bookingId}, ${p.name}` })} className="min-h-11 text-[15px] font-bold text-navy">Ask us</button>}
        {onCancel && <button type="button" onClick={onCancel} className="min-h-11 text-[15px] font-bold text-red-700">Cancel</button>}
      </div>
    </li>
  );
}

/**
 * One trip: how full it is, who is on it by boarding place, and everything
 * the company may do with it. The coach at the top stands where the company
 * last marked the bus, never at a guessed place.
 */
export default function TripPage({ id, can, onBack, onBoard, onSeats, onChanged }: { id: string; can: (permission: string) => boolean; onBack: () => void; onBoard: () => void; /** Opens the seats sold at the office, for staff who may. */ onSeats?: () => void; onChanged: () => void }) {
  const [data, setData] = useState<Manifest | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [asking, setAsking] = useState<{ kind: "move"; move: Move } | { kind: "cancel-trip" } | { kind: "cancel-one"; passenger: Passenger } | { kind: "stop" | "reopen" } | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch(`/api/operators/manifest?departureId=${encodeURIComponent(id)}`)).json();
      if (result.success) setData(result);
      else setError(result.error || "We could not load this trip");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, [id]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const back = { href: "#timetable", label: "Back to trips", onClick: (event: MouseEvent) => { event.preventDefault(); onBack(); } };
  if (!data) {
    return (
      <WithBand band={<JourneyBand title="Trip" back={back} />}>
        {error ? <Say tone="bad">{error}</Say> : <Panel><Waiting>Loading passengers</Waiting></Panel>}
      </WithBand>
    );
  }

  const { departure: trip, passengers, stops = [] } = data;
  const active = passengers.filter((p) => !gone(p));
  const left = passengers.filter(gone);
  const unpaid = active.filter((p) => !confirmed(p));
  // Seats sold at the company's own office. Only the company looks after these
  // people, so they never count in the steps and cancellations below.
  const office = data.office ?? [];
  const officeGuests: Passenger[] = officePeople(office, id);
  const officeSold = office.filter((seat) => seat.kind === "sold").length;
  const kept = office.length - officeSold;
  const everyone = [...active, ...officeGuests];
  const boarded = everyone.filter((p) => p.boardedAt).reduce((n, p) => n + (p.seats ?? 1), 0);
  const booked = data.seatsFilled + officeSold;
  const all = (status: string) => active.length > 0 && active.every((p) => p.status === status || (status === "Arrived" && p.status === "Completed"));
  const step = all("Arrived") ? 4 : all("Departed") ? 3 : all("Boarding") ? 2 : 1;
  const cancelled = trip.status === "cancelled";
  const time = trip.departureTime?.slice(0, 5) ?? "";
  const days = daysFromNow(trip.travelDate);
  const move = !cancelled && can("manageBoarding") && days <= 1 ? MOVES.find((m) => active.length > 0 && active.some((p) => p.status !== m.status) && active.every((p) => canTransitionJourneyStatus(p.status ?? "Booked", m.status))) : undefined;
  const mayCancelTrip = !cancelled && days >= 0 && can("manageTrips") && (active.length === 0 || (can("cancelBookings") && active.every(canCancel)));
  const groups = stops.length > 1 ? stops.map((stop, index) => ({ ...stop, people: everyone.filter((p) => p.boardingStopId === stop.id || (index === 0 && !p.boardingStopId)) })).map((group) => ({ ...group, seats: group.people.reduce((sum, p) => sum + (p.seats ?? 1), 0) })).filter((group) => group.people.length) : [{ id: "all", label: stops[0]?.label ?? "", time: null, seats: booked, people: everyone }];

  const send = async (url: string, method: string, body: unknown): Promise<Record<string, unknown> | null> => {
    setError("");
    setMessage("");
    try {
      const result = await (await authFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
      if (result.success) return result;
      const who = Array.isArray(result.details) ? ` (${(result.details as { bookingId?: string }[]).map((item) => item.bookingId).join(", ")})` : "";
      setError(`${result.error || "That did not work"}${who}`);
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
    return null;
  };
  const finish = async (text: string) => {
    setMessage(text);
    await load();
    onChanged();
  };
  const refundNote = (result: Record<string, unknown>) => {
    const refunds = Array.isArray(result.refundsNeeded) ? result.refundsNeeded.length : 0;
    return refunds ? ` ${count(refunds, "passenger")} already paid. Travel with Hawkins pays them back.` : "";
  };

  const onYes = async (reason: string) => {
    if (!asking) return;
    if (asking.kind === "move") {
      if (await send("/api/operators/manifest", "PATCH", { departureId: id, status: asking.move.status })) await finish(`Marked: ${asking.move.button.toLowerCase()}.`);
    } else if (asking.kind === "cancel-one") {
      const result = await send("/api/operators/bookings/cancel", "POST", { bookingId: asking.passenger.bookingId, reason });
      if (result) await finish(`${asking.passenger.name}'s booking is cancelled, and we told them why.${refundNote(result)}`);
    } else if (asking.kind === "cancel-trip") {
      // Passengers first, so everyone is told and refunds are noted; the
      // server refuses to cancel a trip that still has people on it.
      const people = active.length ? await send("/api/operators/bookings/cancel", "POST", { departureId: id, reason }) : {};
      if (people) {
        if (await send(`/api/operators/departures/${id}`, "PATCH", { action: "cancel" })) await finish(`This trip is cancelled.${active.length ? ` We told ${count(active.length, "passenger")} why.` : ""}${refundNote(people)}`);
        else await load();
      }
    } else if (await send(`/api/operators/departures/${id}`, "PATCH", { action: asking.kind })) {
      await finish(asking.kind === "stop" ? "Sales are stopped. People who already booked keep their seats." : "This trip is on sale again.");
    }
    setAsking(null);
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([createCsvFromBookings([...passengers, ...officeGuests])], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `passengers-${trip.travelDate}-${time.replace(":", "")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <WithBand
      band={
        <JourneyBand
          title={`${trip.from} to ${trip.to}`}
          subtitle={`${dayName(trip.travelDate, true)}${time ? `, ${time}` : ""}`}
          back={back}
          {...(cancelled ? {} : { step, steps: ROAD, stepsLabel: "Where this trip is", caption: "Your team marks each step" })}
        />
      }
    >
      <div className="mb-4 hidden print:block">
        <h1 className="text-xl font-extrabold">{trip.from} to {trip.to}</h1>
        <p>{dayName(trip.travelDate, true)}, {time}. {booked} of {trip.capacity} seats.</p>
      </div>
      <div className="grid gap-4 print:block lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-6">
        <div className="contents print:hidden lg:grid lg:content-start lg:gap-6">
          {error && <Say tone="bad">{error}</Say>}
          {message && <Say tone="good">{message}</Say>}
          <Panel>
            {cancelled ? <Tag tone="bad">This trip is cancelled</Tag> : <BusFill capacity={trip.capacity} booked={booked} onBoard={boarded} kept={kept} />}
            {!cancelled && <p className="mt-3 text-xl font-extrabold tracking-[-0.01em] text-navy">{booked} of {trip.capacity} seats taken</p>}
            {!cancelled && <BusKey booked={booked} onBoard={boarded} free={Math.max(0, trip.capacity - booked - kept)} kept={kept} left={step > 2} />}
            <p className="mt-3 text-[15px] text-slate-text">
              {trip.vehicle ? [trip.vehicle.displayName, trip.vehicle.registrationNumber].filter(Boolean).join(", ") : "No bus chosen for this trip"}
              {trip.status === "closed" ? ". Sales are stopped." : ""}
            </p>
            {data.office === null && <div className="mt-3"><Say tone="wait">We could not load the seats sold at your office. Open this page again before you print the list.</Say></div>}
            {!cancelled && (
              <div className="mt-5 grid gap-2.5">
                {can("manageBoarding") && days >= -1 && days <= 1 && everyone.length > 0 && step < 3 && <button type="button" onClick={onBoard} className={primaryButton}>Board passengers</button>}
                {onSeats && days >= 0 && step < 3 && <button type="button" onClick={onSeats} className={`${smallPlain} min-h-[52px]`}>{office.length ? "Seats at your office" : "Add a person from your office"}</button>}
                {move && <button type="button" onClick={() => setAsking({ kind: "move", move })} className={`${smallPlain} min-h-[52px]`}>{move.button}</button>}
              </div>
            )}
            {!move && !cancelled && days <= 1 && unpaid.length > 0 && step === 1 && can("manageBoarding") && (
              <p className="mt-3 text-sm leading-relaxed text-slate-text">{count(unpaid.length, "booking")} {unpaid.length === 1 ? "is" : "are"} not paid yet. You can mark the bus as boarding when {unpaid.length === 1 ? "it is" : "they are"} paid or cancelled.</p>
            )}
          </Panel>

          <Panel title="This trip" className="order-1 lg:order-none">
            <div className="mt-3 grid gap-2">
              {everyone.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => window.print()} className={smallPlain}>Print the list</button>
                  <button type="button" onClick={download} className={smallPlain}>Download it</button>
                </div>
              )}
              {!cancelled && days >= 0 && can("manageTrips") && (trip.status === "published" || trip.status === "closed") && (
                <button type="button" onClick={() => setAsking({ kind: trip.status === "published" ? "stop" : "reopen" })} className={smallPlain}>{trip.status === "published" ? "Stop selling seats" : "Sell seats again"}</button>
              )}
              {mayCancelTrip && <button type="button" onClick={() => setAsking({ kind: "cancel-trip" })} className={smallRed}>Cancel this trip</button>}
              <button type="button" onClick={() => askAbout({ kind: "trip", id, label: `${trip.from} to ${trip.to}, ${trip.travelDate} ${time}` })} className={`${textLink} justify-self-start`}>Ask us about this trip</button>
            </div>
          </Panel>
        </div>

        <Panel title={everyone.length ? count(everyone.length, "booking") : cancelled || days < 0 ? "No passengers" : "No passengers yet"} note={everyone.length || cancelled || days < 0 ? undefined : "They show here as soon as someone books."} className="print:!mb-0 print:!break-inside-auto print:!p-0 print:!shadow-none">
          {groups.map((group) => (
            <div key={group.id} className="mt-4 first-of-type:mt-3">
              {group.label && group.people.length > 0 && (
                <h3 className="flex items-baseline justify-between gap-3 rounded-lg bg-[#eef3fa] px-3 py-2 text-[15px] font-bold text-navy">
                  <span>{group.time ? `${group.time}  ` : ""}{group.label}</span>
                  <span className="flex-none font-semibold text-[#43566a]">{count(group.seats, "seat")}</span>
                </h3>
              )}
              <ul className="divide-y divide-[#e6ebf3]">
                {group.people.map((p) => <PassengerRow key={p.bookingId} passenger={p} onCancel={!p.office && can("cancelBookings") && canCancel(p) && !p.boardedAt ? () => setAsking({ kind: "cancel-one", passenger: p }) : undefined} />)}
              </ul>
            </div>
          ))}
          {left.length > 0 && (
            <details className="mt-4 border-t border-[#e6ebf3] pt-2 print:hidden">
              <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] font-bold text-slate-text">{count(left.length, "cancelled or unpaid booking")}</summary>
              <ul className="divide-y divide-[#e6ebf3]">{left.map((p) => <PassengerRow key={p.bookingId} passenger={p} />)}</ul>
            </details>
          )}
        </Panel>
      </div>

      {asking?.kind === "move" && <Ask title={asking.move.question} yes="Yes" no="Not yet" onYes={onYes} onClose={() => setAsking(null)}><p>{asking.move.note}</p></Ask>}
      {asking?.kind === "stop" && <Ask title="Stop selling seats?" yes="Stop selling" onYes={onYes} onClose={() => setAsking(null)}><p>Nobody new can book this trip. People who already booked keep their seats.</p></Ask>}
      {asking?.kind === "reopen" && <Ask title="Sell seats again?" yes="Sell again" onYes={onYes} onClose={() => setAsking(null)}><p>Travellers can book this trip again straight away.</p></Ask>}
      {asking?.kind === "cancel-one" && (
        <Ask title={`Cancel ${asking.passenger.name}'s booking?`} yes="Cancel the booking" danger reason={{ label: "Why? We send this to the passenger.", placeholder: "For example: the bus is smaller today" }} onYes={onYes} onClose={() => setAsking(null)}>
          <p>If they already paid, Travel with Hawkins pays them back.</p>
        </Ask>
      )}
      {asking?.kind === "cancel-trip" && (
        <Ask title="Cancel this trip?" yes="Cancel the trip" danger reason={active.length ? { label: "Why? We send this to every passenger.", placeholder: "For example: the bus has broken down" } : undefined} onYes={onYes} onClose={() => setAsking(null)}>
          <p>{active.length ? `${count(active.length, "booking")} will be cancelled, and we tell each passenger. Anyone who paid gets their money back from Travel with Hawkins.` : "Nobody has booked it online."}</p>
          {officeGuests.length > 0 && <p className="font-bold text-navy-midnight">{count(officeGuests.length, "booking")} from your office {officeGuests.length === 1 ? "is" : "are"} not told by us. Please call them yourself.</p>}
          <p className="font-bold text-red-800">You can&apos;t undo this.</p>
        </Ask>
      )}
    </WithBand>
  );
}
