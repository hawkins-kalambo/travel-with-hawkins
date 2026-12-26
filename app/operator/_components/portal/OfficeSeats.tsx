"use client";

import { useCallback, useEffect, useMemo, useState, type MouseEvent } from "react";
import { Minus, Phone, Plus } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import type { BookingRecord } from "@/lib/bookingTypes";
import { officeSales, type OfficeSale, type OfficeSeat } from "@/lib/officeSeats";
import { seatLabels, type SeatLayout } from "@/lib/seatLayout";
import JourneyBand from "@/app/components/booking/JourneyBand";
import SeatMap from "@/app/components/SeatMap";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import { WithBand } from "./OperatorFrame";
import { Ask, Choice, count, dayName, daysFromNow, Panel, Say, smallPlain, Tag, Waiting } from "./look";
import { send } from "./send";

type Person = { name: string; phone: string; boardingStopId: string | null; getsOff: string | null; toPay: number };
type Stop = { id: string; label: string };
type Trip = {
  departure: { capacity: number; travelDate: string; departureTime: string | null; from: string; to: string; status: string | null };
  stops?: Stop[];
  seatsFilled: number;
  layout?: SeatLayout | null;
  taken?: string[];
  fare?: number;
  office?: OfficeSeat[] | null;
};

/** People who bought at the office, in the shape of the trip's passenger list. */
export function officePeople(office: OfficeSeat[], tripId: string) {
  return officeSales(office).map((sale) => ({
    bookingId: sale.code,
    tripId,
    name: sale.name ?? "Passenger",
    phone: sale.phone ?? undefined,
    seats: sale.seats,
    seatNumbers: sale.seatNumbers,
    boardingStopId: sale.boardingStopId,
    journeyDestination: sale.getsOff ?? undefined,
    status: "Confirmed",
    paymentMode: "full_upfront",
    fareStatus: sale.cashTakenAt ? "cash_collected" : sale.toPay > 0 ? "unpaid" : "paid",
    fare: sale.toPay,
    boardedAt: sale.boardedAt,
    office: true as const,
  })) as (BookingRecord & { seatNumbers: string[]; boardingStopId: string | null; boardedAt: string | null; office: true })[];
}

const seatWords = (seats: string[], n: number) => (seats.length ? `${seats.length === 1 ? "Seat" : "Seats"} ${seats.join(", ")}` : count(n, "seat"));

/** Name, where they travel and what is still to pay, for the seats just chosen. */
function PersonForm({ seats, stops, to, fare, before, onSave, onClose, error }: { seats: { labels: string[]; count: number }; stops: Stop[]; to: string; fare: number; /** What was typed when the seat turned out to be taken. */ before: Person | null; onSave: (person: Person) => Promise<void>; onClose: () => void; error: string }) {
  const [name, setName] = useState(before?.name ?? "");
  const [phone, setPhone] = useState(before?.phone ?? "");
  const [from, setFrom] = useState(before?.boardingStopId ?? stops[0]?.id ?? "");
  const [off, setOff] = useState(before?.getsOff ?? "");
  const [pays, setPays] = useState<"paid" | "bus">(before?.toPay ? "bus" : "paid");
  const [price, setPrice] = useState(String(before?.toPay || fare || ""));
  const later = stops.slice(stops.findIndex((stop) => stop.id === from) + 1);
  return (
    <Ask
      title={`Who sits in ${seatWords(seats.labels, seats.count).replace(/^S/, "s")}?`}
      yes="Save"
      ready={Boolean(name.trim()) && (pays === "paid" || Number(price) > 0)}
      onYes={() => onSave({ name, phone, boardingStopId: from || null, getsOff: off || null, toPay: pays === "bus" ? Number(price) : 0 })}
      onClose={onClose}
    >
      <div className="mt-2 grid gap-4 text-navy-midnight">
        <label><span className={fieldLabel}>Name</span><input required maxLength={80} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} className={fieldInput} /></label>
        <label><span className={fieldLabel}>Phone number, if you have it</span><input type="tel" maxLength={20} autoComplete="off" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0991 234 567" className={fieldInput} /></label>
        {stops.length > 1 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label><span className={fieldLabel}>Gets on at</span><select value={from} onChange={(event) => { setFrom(event.target.value); setOff(""); }} className={fieldInput}>{stops.map((stop) => <option key={stop.id} value={stop.id}>{stop.label}</option>)}</select></label>
            <label><span className={fieldLabel}>Gets off at</span><select value={off} onChange={(event) => setOff(event.target.value)} className={fieldInput}><option value="">{to}</option>{[...later].reverse().filter((stop) => stop.label !== to).map((stop) => <option key={stop.id} value={stop.label}>{stop.label}</option>)}</select></label>
          </div>
        )}
        <div>
          <p className={fieldLabel}>The fare</p>
          <Choice label="The fare" value={pays} onChange={setPays} options={[{ value: "paid", label: "Already paid" }, { value: "bus", label: "Pays on the bus" }]} />
          {pays === "bus" && <label className="mt-3 block"><span className={fieldLabel}>{seats.count > 1 ? "To collect for each seat, in MWK" : "To collect, in MWK"}</span><input type="number" inputMode="numeric" min={1} max={10000000} value={price} onChange={(event) => setPrice(event.target.value)} className={fieldInput} /></label>}
        </div>
        {error && <Say tone="bad">{error}</Say>}
      </div>
    </Ask>
  );
}

function Key({ bus }: { bus: { colour: string; text: string }[] }) {
  return <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[15px] text-[#43566a]">{bus.map((part) => <li key={part.text} className="flex items-center gap-2"><span aria-hidden="true" className={`h-4 w-4 flex-none rounded-[4px] ${part.colour}`} />{part.text}</li>)}</ul>;
}

/**
 * Seats the company sells itself. Staff tap seats on the bus and put a person
 * there, or keep them for the office; either way nobody can book them online.
 * The server takes the same lock as an online booking, so if a traveller was
 * a moment faster the office is told, and the map shows it.
 */
export default function OfficeSeats({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const [data, setData] = useState<Trip | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [howMany, setHowMany] = useState(1);
  const [asking, setAsking] = useState<{ kind: "person"; labels: string[]; count: number } | { kind: "free"; sale: OfficeSale } | null>(null);
  const [formError, setFormError] = useState("");
  const [draft, setDraft] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);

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

  const office = useMemo(() => data?.office ?? [], [data]);
  const sales = useMemo(() => officeSales(office), [office]);
  const back = { href: `#trip/${id}`, label: "Back to the trip", onClick: (event: MouseEvent) => { event.preventDefault(); onBack(); } };
  if (!data || !data.office) {
    return (
      <WithBand band={<JourneyBand title="Seats at your office" back={back} />}>
        {error || data ? <Say tone="bad">{error || "We could not load the seats at your office. Try again in a moment."}</Say> : <Panel><Waiting>Loading the seats</Waiting></Panel>}
      </WithBand>
    );
  }

  const { departure: trip, stops = [], fare = 0 } = data;
  const layout = data.layout && seatLabels(data.layout).length ? data.layout : null;
  const kept = office.filter((seat) => seat.kind === "kept");
  const keptSeats = kept.flatMap((seat) => (seat.seat ? [seat.seat] : []));
  const soldSeats = office.flatMap((seat) => (seat.kind === "sold" && seat.seat ? [seat.seat] : []));
  const online = (data.taken ?? []).filter((seat) => !keptSeats.includes(seat) && !soldSeats.includes(seat));
  const free = Math.max(0, trip.capacity - data.seatsFilled - office.length);
  const closed = trip.status === "cancelled" || trip.status === "completed" || daysFromNow(trip.travelDate) < 0;

  const picked = chosen.filter((seat) => !online.includes(seat) && !soldSeats.includes(seat));
  const n = layout ? picked.length : howMany;
  const allKept = picked.length > 0 && picked.every((seat) => keptSeats.includes(seat));
  const someFree = layout ? picked.some((seat) => !keptSeats.includes(seat)) : free >= howMany;
  const room = layout ? n > 0 : howMany <= free + kept.length;

  const run = async (work: ReturnType<typeof send>, done: string) => {
    setBusy(true);
    setError("");
    setFormError("");
    setMessage("");
    const sent = await work;
    if (sent.ok) {
      setMessage(done);
      setChosen([]);
      setHowMany(1);
      setAsking(null);
      setDraft(null);
      onChanged();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    // A refused seat was taken by someone else, so show the bus as it is now.
    await load();
    setBusy(false);
    return sent;
  };
  const hold = (kind: "kept" | "sold", person?: Person) => send("/api/operators/office-seats", "POST", { departureId: id, kind, ...(layout ? { seats: picked } : { count: howMany }), ...person });
  const release = (ids: string[]) => send("/api/operators/office-seats", "DELETE", { departureId: id, ids });
  const words = seatWords(picked, n);

  const save = async (person: Person) => {
    const sent = await run(hold("sold", person), `${person.name.trim()} has ${words.replace(/^S/, "s")}. Nobody can book ${n === 1 ? "it" : "them"} online.`);
    if (sent.ok) return;
    if (!sent.error.includes("just taken")) return setFormError(sent.error);
    // Back to the bus to choose another seat; what was typed is kept.
    setDraft(person);
    setAsking(null);
    setError(sent.error);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const keep = async () => {
    const sent = await run(hold("kept"), `${words} ${n === 1 ? "is" : "are"} kept for your office. Nobody can book ${n === 1 ? "it" : "them"} online.`);
    if (!sent.ok) setError(sent.error);
  };
  const sellOnline = async (ids: string[], what: string) => {
    const sent = await run(release(ids), `${what} on sale online again.`);
    if (!sent.ok) setError(sent.error);
  };

  const actions = (
    <>
      <button type="button" disabled={busy || !room} onClick={() => { setFormError(""); setAsking({ kind: "person", labels: picked, count: n }); }} className={`${primaryButton} w-full !px-2`}>Add a person</button>
      {allKept ? (
        <button type="button" disabled={busy} onClick={() => void sellOnline(kept.filter((seat) => seat.seat && picked.includes(seat.seat)).map((seat) => seat.id), `${words} ${n === 1 ? "is" : "are"}`)} className={`${smallPlain} min-h-[52px] w-full !px-2`}>Sell online again</button>
      ) : (
        <button type="button" disabled={busy || !someFree} onClick={() => void keep()} className={`${smallPlain} min-h-[52px] w-full !px-2`}>Keep for office</button>
      )}
    </>
  );

  return (
    <WithBand band={<JourneyBand title="Seats at your office" subtitle={`${trip.from} to ${trip.to}, ${dayName(trip.travelDate).replace(/^T/, "t")}${trip.departureTime ? ` ${trip.departureTime.slice(0, 5)}` : ""}`} back={back} />}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-6">
        <div className="grid min-w-0 content-start gap-4">
          {error && <Say tone="bad">{error}</Say>}
          {message && <Say tone="good">{message}</Say>}
          {closed ? (
            <Panel title="This trip is closed" note="You can't change its seats any more." />
          ) : layout ? (
            <Panel title="Tap the seats you sold" note="What you fill here, travellers can't book online.">
              <div className="mt-4"><Key bus={[{ colour: "border-2 border-[#8da2c2] bg-white", text: `${free} free` }, { colour: "bg-[#c9d3e2]", text: "Booked online" }, { colour: "bg-navy", text: "Sold by you" }, { colour: "border-2 border-dashed border-navy bg-[#dbe6f6]", text: "Kept for you" }]} /></div>
              <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:gap-8">
                <div className="max-w-full overflow-x-auto sm:flex-none"><SeatMap layout={layout} mode="pick" taken={online} office={soldSeats} kept={keptSeats} selected={picked} onSeat={(seat) => { setMessage(""); setError(""); setChosen(picked.includes(seat) ? picked.filter((one) => one !== seat) : [...picked, seat].sort((a, b) => Number(a) - Number(b))); }} /></div>
                {n > 0 ? (
                  <div className="sticky bottom-[76px] z-10 -mx-1 w-full self-stretch rounded-[18px] bg-white px-4 pb-4 pt-2 shadow-[0_0_0_1.5px_#d3dcea,0_10px_30px_rgba(11,25,49,0.22)] sm:static sm:mx-0 sm:max-w-xs sm:self-start sm:shadow-none sm:p-0 lg:bottom-6">
                    <p className="flex items-center justify-between gap-3 text-xl font-extrabold leading-tight tracking-[-0.01em] text-navy">{words}<button type="button" onClick={() => setChosen([])} className="min-h-11 flex-none px-1 text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">Clear</button></p>
                    <div className="mt-1.5 grid grid-cols-2 gap-2 sm:mt-2 sm:grid-cols-1">{actions}</div>
                  </div>
                ) : (
                  <p className="max-w-xs text-center text-[15px] leading-relaxed text-slate-text sm:pt-2 sm:text-left">Choose one seat or more. Then write who sits there, or keep the seats for your office.</p>
                )}
              </div>
            </Panel>
          ) : (
            <Panel title="How many seats did you sell?" note="This bus has no seat drawing, so we only count its seats.">
              <div className="mt-4 flex items-center gap-4">
                <button type="button" aria-label="One seat less" disabled={howMany <= 1} onClick={() => setHowMany(howMany - 1)} className={`${smallPlain} h-14 w-14 flex-none !px-0`}><Minus size={22} aria-hidden="true" /></button>
                <p aria-live="polite" className="min-w-14 text-center text-[44px] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-navy">{howMany}</p>
                <button type="button" aria-label="One seat more" disabled={howMany >= free + kept.length} onClick={() => setHowMany(howMany + 1)} className={`${smallPlain} h-14 w-14 flex-none !px-0`}><Plus size={22} aria-hidden="true" /></button>
                <p className="text-[15px] leading-snug text-slate-text">{free} of {trip.capacity} seats are free{kept.length ? `, and ${kept.length} kept for you` : ""}</p>
              </div>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">{actions}</div>
            </Panel>
          )}
        </div>

        <Panel title={sales.length ? count(sales.reduce((sum, sale) => sum + sale.seats, 0), "seat sold by you", "seats sold by you") : "Nobody from your office yet"} note={sales.length ? undefined : "People you put on this bus show here, and in the list your conductor uses."} className="h-fit">
          {sales.length > 0 && (
            <ul className="mt-1 divide-y divide-[#e6ebf3]">
              {sales.map((sale) => (
                <li key={sale.code} className="py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{sale.name}</p>
                      <p className="text-[15px] leading-snug text-slate-text">{[seatWords(sale.seatNumbers, sale.seats), sale.getsOff && `to ${sale.getsOff}`].filter(Boolean).join(", ")}</p>
                    </div>
                    {sale.boardedAt ? <Tag tone="good">On board</Tag> : sale.toPay > 0 && !sale.cashTakenAt ? <Tag>Collect {formatMwk(sale.toPay)}</Tag> : <Tag tone="good">{sale.cashTakenAt ? "Paid in cash" : "Fare paid"}</Tag>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5">
                    {sale.phone && <a href={`tel:${sale.phone}`} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><Phone size={17} aria-hidden="true" /> Call</a>}
                    {!sale.boardedAt && !closed && <button type="button" onClick={() => setAsking({ kind: "free", sale })} className="min-h-11 text-[15px] font-bold text-red-700">Take off the bus</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {kept.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-[#e6ebf3] pt-3">
              <p className="text-[15px] leading-snug text-[#27394d]"><span className="font-bold">{count(kept.length, "seat")} kept for you</span>{keptSeats.length ? <span className="block text-slate-text">{seatWords([...keptSeats].sort((a, b) => Number(a) - Number(b)), kept.length)}</span> : null}</p>
              {!closed && <button type="button" disabled={busy} onClick={() => void sellOnline(kept.map((seat) => seat.id), kept.length === 1 ? "The seat is" : "The seats are")} className="min-h-11 text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">{kept.length === 1 ? "Sell it online" : "Sell them all online"}</button>}
            </div>
          )}
          <p className="mt-3 border-t border-[#e6ebf3] pt-3 text-sm leading-relaxed text-slate-text">Travel with Hawkins sends no messages to these passengers and takes no fee for them. If the trip changes, please call them yourself.</p>
        </Panel>
      </div>

      {asking?.kind === "person" && <PersonForm seats={asking} before={draft} stops={stops} to={trip.to} fare={fare} error={formError} onSave={save} onClose={() => setAsking(null)} />}
      {asking?.kind === "free" && (
        <Ask title={`Take ${asking.sale.name} off this bus?`} yes="Take off the bus" danger onYes={async () => { const sent = await run(release(asking.sale.ids), `${asking.sale.name} is off this bus. ${asking.sale.seats === 1 ? "The seat is" : "The seats are"} on sale online.`); if (!sent.ok) { setError(sent.error); setAsking(null); } }} onClose={() => setAsking(null)}>
          <p>Travellers can book {seatWords(asking.sale.seatNumbers, asking.sale.seats).replace(/^S/, "s")} online straight away. If they paid you, give their money back yourself.</p>
        </Ask>
      )}
    </WithBand>
  );
}
