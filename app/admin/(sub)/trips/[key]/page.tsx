"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Phone } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { bookingState, fareIsPaid, fareTotal, isGone, seatIsPaid } from "@/lib/adminBooking";
import { readTripKey } from "@/lib/adminTrips";
import { shortPlace } from "@/lib/ambassadorEarnings";
import { canTransitionJourneyStatus } from "@/lib/bookingLifecycle";
import type { BookingRecord } from "@/lib/bookingTypes";
import { createCsvFromBookings } from "@/lib/csvUtils";
import { formatMwk } from "@/lib/currency";
import { officePeople } from "@/lib/officePeople";
import type { OfficeSeat } from "@/lib/officeSeats";
import { Ask, BusFill, count, dayName, daysFromNow, Panel, Say, smallNavy, smallPlain, smallRed, Tag, textLink, today, Waiting } from "@/app/components/portal/look";
import { send } from "@/app/components/portal/send";
import { useAdmin } from "@/app/admin/_components/AdminProvider";
import PageTop from "@/app/admin/_components/PageTop";

type Person = BookingRecord & { boardingStopId?: string | null; seatNumbers?: string[]; boardedAt?: string | null; office?: boolean };
type Trip = {
  bus: boolean;
  company: { id: string; name: string; test: boolean } | null;
  departure: { capacity: number | null; travelDate: string; departureTime: string | null; from: string; to: string; status: string | null; vehicle: { registrationNumber: string; displayName: string | null } | null };
  passengers: Person[];
  stops: { id: string; label: string; time: string | null }[];
  seatsFilled: number;
  office: OfficeSeat[] | null;
};

const MOVES = [
  { status: "Boarding", button: "Start boarding", question: "Start boarding?", note: "This marks everyone on this trip as boarding." },
  { status: "Departed", button: "The bus has left", question: "Has the bus left?", note: "This marks everyone on this trip as on the road." },
  { status: "Arrived", button: "The bus has arrived", question: "Has the bus arrived?", note: "This marks everyone on this trip as arrived." },
  { status: "Completed", button: "Finish this trip", question: "Finish this trip?", note: "Everyone is marked as finished. Travellers may be asked how the trip was." },
] as const;
type Asking = { kind: "move"; move: (typeof MOVES)[number] } | { kind: "stop" | "reopen" | "cancel" };

function PersonRow({ person, end }: { person: Person; end: string }) {
  const state = person.office ? { tone: "plain" as const, text: person.fareStatus === "unpaid" ? `Pays ${formatMwk(person.fare ?? 0)} at the bus` : "Paid at the office" } : bookingState(person, today());
  const due = !person.office && !isGone(person) && seatIsPaid(person) && !fareIsPaid(person) ? fareTotal(person) : 0;
  const words = [person.seatNumbers?.length ? `Seat ${person.seatNumbers.join(", ")}` : count(person.seats ?? 1, "seat"), person.journeyDestination && person.journeyDestination !== end && `to ${shortPlace(person.journeyDestination)}`].filter(Boolean).join(", ");
  const inside = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{person.name || "Traveller"}</span>
        <span className="block text-sm leading-snug text-slate-text">{words}<span className="hidden print:inline">, {person.phone}</span></span>
      </span>
      <span className="flex flex-none flex-col items-end gap-1"><Tag tone={person.boardedAt && !isGone(person) ? "good" : state.tone}>{person.boardedAt && !isGone(person) ? "On board" : state.text}</Tag>{due > 0 && <span className="text-sm font-semibold tabular-nums text-[#43566a]">Fare {formatMwk(due)}</span>}</span>
    </>
  );
  return (
    <li className="flex items-center gap-1 break-inside-avoid">
      {person.office ? <div className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2.5">{inside}</div> : (
        <Link href={`/admin/bookings/${encodeURIComponent(person.bookingId ?? "")}`} className="-mx-2 flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-[#f4f8fd] focus-visible:outline-2 focus-visible:outline-orange">{inside}<ChevronRight size={18} aria-hidden="true" className="flex-none text-[#8da2c2] max-sm:hidden print:hidden" /></Link>
      )}
      {person.phone && !person.office && !isGone(person) && <a href={`tel:${person.phone}`} aria-label={`Call ${person.name}`} className="-mr-2 grid h-11 w-11 flex-none place-items-center rounded-xl text-navy hover:bg-[#eef3fa] print:hidden"><Phone size={19} aria-hidden="true" /></a>}
    </li>
  );
}

/** One bus: how full it is, everyone on it, and what the team may do with it. */
export default function AdminTripPage() {
  const key = decodeURIComponent(String(useParams<{ key: string }>().key));
  const { viewer } = useAdmin();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [asking, setAsking] = useState<Asking | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch(`/api/admin/trips/${encodeURIComponent(key)}`, { cache: "no-store" })).json();
      if (result.success) setTrip(result);
      else setError(result.error || "We could not load this trip.");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, [key]);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const back = { href: `/admin/trips${trip && trip.departure.travelDate !== today() ? `?from=${trip.departure.travelDate}` : ""}`, label: "All trips" };
  if (!trip) return <><PageTop title="Trip" back={{ href: "/admin/trips", label: "All trips" }} />{error ? <Say tone="bad">{error}</Say> : <Panel><Waiting>Loading the passengers</Waiting></Panel>}</>;

  const { departure: bus } = trip;
  const active = trip.passengers.filter((person) => !isGone(person));
  const left = trip.passengers.filter(isGone);
  const guests: Person[] = officePeople(trip.office ?? [], key);
  const officeSold = (trip.office ?? []).filter((seat) => seat.kind === "sold").length;
  const kept = (trip.office ?? []).length - officeSold;
  const everyone = [...active, ...guests];
  const booked = trip.seatsFilled + officeSold;
  const paidSeats = active.filter(seatIsPaid).reduce((sum, person) => sum + (person.seats ?? 1), 0);
  const boarded = everyone.filter((person) => person.boardedAt).reduce((sum, person) => sum + (person.seats ?? 1), 0);
  const toCollect = active.filter((person) => seatIsPaid(person) && !fareIsPaid(person)).reduce((sum, person) => sum + fareTotal(person), 0);
  const cancelled = bus.status === "cancelled";
  const time = bus.departureTime?.slice(0, 5) ?? "";
  const days = daysFromNow(bus.travelDate);
  const move = !viewer && !cancelled && days <= 1 ? MOVES.find((one) => active.length > 0 && active.some((person) => person.status !== one.status) && active.every((person) => canTransitionJourneyStatus(person.status, one.status))) : undefined;
  const mayCancel = !viewer && !cancelled && days >= 0 && (trip.bus || active.length > 0) && active.every((person) => canTransitionJourneyStatus(person.status, "Cancelled"));
  const mayStop = !viewer && trip.bus && days >= 0 && (bus.status === "published" || bus.status === "closed");
  const groups = trip.stops.length > 1 ? trip.stops.map((stop, index) => ({ ...stop, people: everyone.filter((person) => person.boardingStopId === stop.id || (index === 0 && !person.boardingStopId)) })).filter((group) => group.people.length) : [{ id: "all", label: "", time: null, people: everyone }];
  const place = readTripKey(key);
  const people = place && "departureId" in place ? { departureId: place.departureId } : { tripId: place?.tripId, companyId: place?.companyId ?? undefined };
  const title = [shortPlace(bus.from), shortPlace(bus.to)].filter(Boolean).join(" to ");

  const refundNote = (result: Record<string, unknown>) => {
    const refunds = Array.isArray(result.refundsNeeded) ? result.refundsNeeded.length : 0;
    return refunds ? ` ${count(refunds, "traveller")} had paid. Give the money back within 3 working days.` : "";
  };
  const onYes = async (reason: string) => {
    if (!asking) return;
    setError("");
    setMessage("");
    let done = "";
    let problem = "";
    if (asking.kind === "move") {
      const sent = await send("/api/admin/bookings", "PATCH", { ...people, status: asking.move.status });
      if (sent.ok) done = "Saved."; else problem = sent.error;
    } else if (asking.kind === "cancel") {
      // People first, so everyone is told why; a bus with people on it can't be cancelled.
      const sent = active.length ? await send("/api/admin/bookings", "PATCH", { ...people, status: "Cancelled", cancellationReason: reason }) : { ok: true as const, result: {} };
      if (!sent.ok) problem = sent.error;
      else {
        const stopped = trip.bus ? await send(`/api/admin/trips/${encodeURIComponent(key)}`, "PATCH", { action: "cancel", reason }) : { ok: true as const, result: {} };
        const told = active.length ? ` We told ${count(active.length, "traveller")} why.${refundNote(sent.result)}` : "";
        if (stopped.ok) done = `The trip is cancelled.${told}`; else problem = `${active.length ? "The bookings are cancelled, but the bus is still on sale. " : ""}${stopped.error}`;
      }
    } else {
      const sent = await send(`/api/admin/trips/${encodeURIComponent(key)}`, "PATCH", { action: asking.kind });
      if (sent.ok) done = asking.kind === "stop" ? "Nobody new can book this trip. People who booked keep their seats." : "This trip is on sale again."; else problem = sent.error;
    }
    setAsking(null);
    await load();
    setMessage(done);
    setError(problem);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([createCsvFromBookings([...trip.passengers, ...guests])], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `passengers-${bus.travelDate}${time ? `-${time.replace(":", "")}` : ""}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageTop back={back} title={title} note={<>{dayName(bus.travelDate, true)}{time && `, ${time}`}. {trip.company?.name ?? "No company"}{trip.company?.test && " (test company)"}</>} />
      <div className="mb-4 hidden print:block"><h1 className="text-xl font-extrabold">{title}</h1><p>{dayName(bus.travelDate, true)}{time && `, ${time}`}. {trip.company?.name}. {count(booked, "seat")}.</p></div>
      {(error || message) && <div className="mb-4 print:hidden">{error ? <Say tone="bad">{error}</Say> : <Say tone="good">{message}</Say>}</div>}
      <div className="grid items-start gap-4 print:block lg:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="contents print:hidden xl:grid xl:min-w-0 xl:gap-6">
          <Panel className="order-1 print:hidden">
            {cancelled ? <Tag tone="bad">This trip is cancelled</Tag> : bus.capacity ? <BusFill capacity={bus.capacity} booked={booked} onBoard={boarded} paid={paidSeats + officeSold} kept={kept} /> : <p className="text-[15px] leading-relaxed text-slate-text">These people booked without choosing a bus, so we don&apos;t know how many seats there are.</p>}
            {!cancelled && <p className="mt-3 text-xl font-extrabold tracking-[-0.01em] text-navy">{bus.capacity ? `${booked} of ${bus.capacity} seats taken` : `${count(booked, "seat")} booked`}</p>}
            {!cancelled && (
              <dl className="mt-3 grid gap-1.5 text-[15px]">
                {([
                  ["On board", boarded, "bg-[#168c4b]"],
                  ["Paid", paidSeats, "bg-[#2a5bb8]"],
                  ["Not paid yet", trip.seatsFilled - paidSeats, "bg-orange"],
                  ["Sold at the company's office", officeSold, "bg-[#2a5bb8]"],
                  ["Kept for the company's office", kept, "bg-[#8da2c2]"],
                  ["Free", bus.capacity ? Math.max(0, bus.capacity - booked - kept) : 0, "border-[1.5px] border-[#a9b8cf] bg-white"],
                ] as const).filter(([label, n]) => n > 0 || label === "Paid").map(([label, n, colour]) => <div key={label} className="flex items-center gap-2.5"><span aria-hidden="true" className={`h-3 w-3 flex-none rounded-[3px] ${colour}`} /><dt className="flex-1 text-[#43566a]">{label}</dt><dd className="font-bold tabular-nums">{n}</dd></div>)}
                {toCollect > 0 && <div className="mt-1 flex justify-between gap-4 border-t border-[#e6ebf3] pt-2.5"><dt className="text-[#43566a]">Fares owed on paid seats</dt><dd className="font-bold tabular-nums">{formatMwk(toCollect)}</dd></div>}
              </dl>
            )}
            <p className="mt-3 border-t border-[#e6ebf3] pt-3 text-[15px] text-slate-text">{bus.vehicle ? [bus.vehicle.displayName, bus.vehicle.registrationNumber].filter(Boolean).join(", ") : trip.bus ? "No bus chosen for this trip" : "No bus"}{bus.status === "closed" && <span className="font-bold text-orange-text">. Sales are stopped.</span>}</p>
            {trip.office === null && <div className="mt-3"><Say tone="wait">We could not load the seats sold at the company&apos;s office. Open this page again.</Say></div>}
            {move && <button type="button" onClick={() => setAsking({ kind: "move", move })} className={`${smallNavy} mt-4 min-h-[52px] w-full`}>{move.button}</button>}
          </Panel>
          <Panel title="This trip" className="order-3 print:hidden">
            <div className="mt-3 grid gap-2">
              {everyone.length > 0 && <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => window.print()} className={smallPlain}>Print the list</button><button type="button" onClick={download} className={smallPlain}>Download it</button></div>}
              {mayStop && <button type="button" onClick={() => setAsking({ kind: bus.status === "published" ? "stop" : "reopen" })} className={smallPlain}>{bus.status === "published" ? "Stop selling seats" : "Sell seats again"}</button>}
              {mayCancel && <button type="button" onClick={() => setAsking({ kind: "cancel" })} className={smallRed}>Cancel this trip</button>}
              {trip.company && <Link href={`/admin/operator-messages?operator=${trip.company.id}`} className={`${textLink} justify-self-start`}>Write to {trip.company.name}</Link>}
            </div>
          </Panel>
        </div>
        <Panel title={everyone.length ? count(everyone.length, "booking") : "Nobody has booked yet"} className="order-2 print:!p-0 print:!shadow-none">
          {groups.map((group) => group.people.length > 0 && (
            <div key={group.id} className="mt-3">
              {group.label && <h3 className="flex items-baseline justify-between gap-3 rounded-lg bg-[#eef3fa] px-3 py-2 text-[15px] font-bold text-navy"><span>{group.time ? `${group.time}  ` : ""}{group.label}</span><span className="flex-none font-semibold text-[#43566a]">{count(group.people.reduce((sum, person) => sum + (person.seats ?? 1), 0), "seat")}</span></h3>}
              <ul className="divide-y divide-[#e6ebf3]">{group.people.map((person) => <PersonRow key={person.bookingId} person={person} end={bus.to} />)}</ul>
            </div>
          ))}
          {left.length > 0 && <details className="mt-3 border-t border-[#e6ebf3] print:hidden"><summary className="min-h-11 cursor-pointer py-3 text-[15px] font-bold text-slate-text">{count(left.length, "cancelled or unpaid booking")}</summary><ul className="divide-y divide-[#e6ebf3]">{left.map((person) => <PersonRow key={person.bookingId} person={person} end={bus.to} />)}</ul></details>}
        </Panel>
      </div>

      {asking?.kind === "move" && <Ask title={asking.move.question} yes="Yes" no="Not yet" onYes={onYes} onClose={() => setAsking(null)}><p>{asking.move.note}</p></Ask>}
      {asking?.kind === "stop" && <Ask title="Stop selling seats?" yes="Stop selling" onYes={onYes} onClose={() => setAsking(null)}><p>Nobody new can book this trip. People who booked keep their seats. The company sees it in its messages.</p></Ask>}
      {asking?.kind === "reopen" && <Ask title="Sell seats again?" yes="Sell again" onYes={onYes} onClose={() => setAsking(null)}><p>Travellers can book this trip again straight away. The company sees it in its messages.</p></Ask>}
      {asking?.kind === "cancel" && (
        <Ask title="Cancel this trip?" yes="Cancel the trip" danger reason={{ label: active.length ? "Why? We send this to every traveller." : "Why? The company sees this.", placeholder: "For example: the bus has broken down" }} onYes={onYes} onClose={() => setAsking(null)}>
          <p>{active.length ? `${count(active.length, "booking")} will be cancelled, and we tell each traveller. People who paid get their fare and booking fee back.` : "Nobody has booked it online."}</p>
          {guests.length > 0 && <p className="font-bold text-navy-midnight">{count(guests.length, "booking")} from the company&apos;s office {guests.length === 1 ? "is" : "are"} not told by us. The company must call them.</p>}
          <p className="font-bold text-red-800">You can&apos;t undo this.</p>
        </Ask>
      )}
    </>
  );
}
