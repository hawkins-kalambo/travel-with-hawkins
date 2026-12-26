"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import {
  applyPending,
  checkBoarding,
  fareDue,
  farePaid,
  findPassenger,
  readTicketInput,
  type BoardingAction,
  type BoardingPassenger,
} from "@/lib/tickets";
import { loadPending, loadTrip, newActionId, savedTrips, savePending, saveTrip, type SavedTrip } from "./boardingStore";
import QrScanner from "./QrScanner";
import { ArrowLeft, Check, ScanLine, X } from "lucide-react";
import { fieldInput, primaryButton } from "@/app/components/booking/styles";
import { Choice, count, dayName, ends, Panel, Say, smallNavy, smallPlain, Tag, toWords, Waiting } from "./look";

type Trip = { id: string; label: string; travelDate: string; departureTime: string | null; capacity: number; passengers: number; boarded: number };
type ScanResult =
  | { tone: "ok"; passenger: BoardingPassenger; note?: string }
  | { tone: "warn"; passenger: BoardingPassenger; note: string }
  | { tone: "bad"; title: string; note: string; passenger?: BoardingPassenger };

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" }) : "";

const seatText = (p: BoardingPassenger) => (p.seatNumbers.length ? `Seat ${p.seatNumbers.join(", ")}` : `${p.seats} seat${p.seats === 1 ? "" : "s"}`);

/**
 * Conductor mode: choose a trip, scan tickets (or type a booking ID), mark
 * cash fares as received. The trip's list is kept on the phone, so this keeps
 * working with no signal; taps are sent when the signal comes back.
 */
export default function BoardingTab({ startWith = null }: { startWith?: string | null }) {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [trip, setTrip] = useState<SavedTrip | null>(null);
  const [pending, setPending] = useState<BoardingAction[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [filter, setFilter] = useState<"waiting" | "boarded" | "all">("waiting");
  const [search, setSearch] = useState("");
  const syncingRef = useRef(false);

  // Trips: from the server, or the lists saved on this phone when offline.
  useEffect(() => {
    const id = window.setTimeout(async () => {
      setPending(loadPending());
      setOnline(navigator.onLine);
      try {
        const res = await authFetch("/api/operators/boarding");
        const data = await res.json();
        if (data?.success) {
          setTrips(data.trips);
          return;
        }
        setError(data?.error || "We could not load your trips");
      } catch {
        setError("No signal. These are the lists saved on this phone.");
      }
      setTrips(
        savedTrips().map((t) => ({ id: t.departureId, label: t.label, travelDate: t.travelDate, departureTime: t.departureTime, capacity: 0, passengers: 0, boarded: 0 }))
      );
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const flush = useCallback(async () => {
    if (syncingRef.current) return;
    const queue = loadPending();
    if (!queue.length || !navigator.onLine) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const res = await authFetch("/api/operators/boarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actions: queue }),
      });
      const data = await res.json();
      if (data?.success) {
        const sent = new Set(queue.map((a) => a.id));
        const failed = (data.results as { id: string; ok: boolean; error?: string }[]).filter((r) => !r.ok);
        // Refused taps (a booking cancelled meanwhile) aren't retried forever.
        const left = loadPending().filter((a) => !sent.has(a.id));
        // Recorded taps become part of the saved lists, so they stay shown.
        const recorded = new Set(failed.length ? queue.filter((a) => !failed.some((f) => f.id === a.id)).map((a) => a.id) : sent);
        const applied = queue.filter((a) => recorded.has(a.id));
        for (const departureId of new Set(applied.map((a) => a.departureId))) {
          const saved = loadTrip(departureId);
          if (saved) saveTrip({ ...saved, passengers: applyPending(saved.passengers, applied.filter((a) => a.departureId === departureId)) });
        }
        setTrip((current) => (current ? { ...current, passengers: applyPending(current.passengers, applied.filter((a) => a.departureId === current.departureId)) } : current));
        savePending(left);
        setPending(left);
        if (failed.length) setError(`${failed.length} tap${failed.length === 1 ? "" : "s"} not recorded: ${failed[0].error}`);
      }
    } catch {
      // Still offline; try again later.
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    const up = () => {
      setOnline(true);
      void flush();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    const timer = window.setInterval(() => void flush(), 15000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.clearInterval(timer);
    };
  }, [flush]);

  const openTrip = async (t: { id: string; label: string; travelDate: string; departureTime: string | null }) => {
    setError("");
    setResult(null);
    try {
      const res = await authFetch(`/api/operators/boarding?departureId=${encodeURIComponent(t.id)}`);
      const data = await res.json();
      if (!data?.success) throw new Error(data?.error || "Couldn't load passengers");
      const saved: SavedTrip = { departureId: t.id, label: t.label, travelDate: t.travelDate, departureTime: t.departureTime, savedAt: data.savedAt, passengers: data.passengers };
      saveTrip(saved);
      setTrip(saved);
    } catch {
      const saved = loadTrip(t.id);
      if (saved) {
        setTrip(saved);
        setError(`No signal. This is the list saved at ${clock(saved.savedAt)}.`);
      } else {
        setError("No signal, and this list is not saved on this phone yet. Open it once where you have signal.");
      }
    }
  };

  const passengers = useMemo(() => (trip ? applyPending(trip.passengers, pending.filter((a) => a.departureId === trip.departureId)) : []), [trip, pending]);

  const queue = useCallback(
    (type: BoardingAction["type"], p: BoardingPassenger) => {
      if (!trip) return;
      const action: BoardingAction = { id: newActionId(), type, bookingId: p.bookingId, departureId: trip.departureId, at: new Date().toISOString() };
      const next = [...loadPending(), action];
      savePending(next);
      setPending(next);
      void flush();
    },
    [trip, flush]
  );

  const handleInput = useCallback(
    (raw: string) => {
      const input = readTicketInput(raw);
      if (!input) {
        setResult({ tone: "bad", title: "Not a Travel with Hawkins ticket", note: "Scan the QR code on the ticket, or type the booking number printed on it." });
        return;
      }
      const p = findPassenger(passengers, input);
      if (!p) {
        setResult({ tone: "bad", title: "Not on this trip", note: "This ticket isn't on this trip's list. Check the date and time on the ticket." });
        return;
      }
      const check = checkBoarding(p);
      if (!check.ok) {
        setResult({ tone: "bad", title: "Can't board", note: check.reason, passenger: p });
        return;
      }
      if (check.alreadyBoarded) {
        setResult({ tone: "warn", passenger: p, note: `Already boarded at ${clock(p.boardedAt)}. Check this isn't a copy of someone else's ticket.` });
        return;
      }
      queue("board", p);
      setResult({ tone: "ok", passenger: { ...p, boardedAt: new Date().toISOString() } });
    },
    [passengers, queue]
  );

  const boardedSeats = passengers.filter((p) => p.boardedAt && checkBoarding(p).ok).reduce((n, p) => n + p.seats, 0);
  const expectedSeats = passengers.filter((p) => checkBoarding(p).ok).reduce((n, p) => n + p.seats, 0);
  const cashTaken = passengers
    .filter((p) => p.fareStatus === "cash_collected")
    .reduce((n, p) => n + fareDue({ ...p, fareStatus: "unpaid" }), 0);
  const shown = passengers
    .filter((p) => (filter === "all" ? true : filter === "boarded" ? Boolean(p.boardedAt) : !p.boardedAt && checkBoarding(p).ok))
    .filter((p) => !search.trim() || `${p.name} ${p.bookingId} ${p.seatNumbers.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase()));
  const resultPassenger = result && "passenger" in result && result.passenger ? passengers.find((p) => p.bookingId === result.passenger!.bookingId) ?? result.passenger : null;

  // Opened from a trip's own page: go straight to that bus.
  const wanted = useRef(startWith);
  useEffect(() => {
    const id = wanted.current;
    const start = id && trips?.find((t) => t.id === id);
    if (!start) return;
    wanted.current = null;
    const timer = window.setTimeout(() => void openTrip(start), 0);
    return () => window.clearTimeout(timer);
  }, [trips]);

  const status = (
    <p role="status" className={`flex items-center gap-2 text-[15px] font-bold ${online ? "text-[#0f6b38]" : "text-orange-text"}`}>
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${online ? "bg-[#168c4b]" : "bg-orange"}`} />
      {online ? "You are online" : "No signal. Keep going, it is saved on this phone"}
      {pending.length > 0 && <span className="font-semibold text-slate-text">{pending.length} waiting to send{syncing ? ", sending" : ""}</span>}
    </p>
  );

  if (!trip) {
    return (
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] lg:gap-6">
        <div className="grid min-w-0 content-start gap-4">
          {error && <Say tone="wait">{error}</Say>}
          <Panel title="Which bus are you at?">
            {!trips ? (
              <Waiting>Loading trips</Waiting>
            ) : trips.length === 0 ? (
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">No trips from yesterday to tomorrow. They show here the day before they leave.</p>
            ) : (
              <ul className="-mx-2 mt-2 divide-y divide-[#e6ebf3]">
                {trips.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => void openTrip(t)} className="flex min-h-[76px] w-full items-center gap-4 rounded-xl px-2 py-3 text-left transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
                      <span className="w-[76px] flex-none">
                        <span className="block text-[26px] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-navy">{t.departureTime ?? "--:--"}</span>
                        <span className="mt-1 block text-sm text-slate-text">{dayName(t.travelDate)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{toWords(t.label)}</span>
                        {t.capacity > 0 && <span className="block text-sm text-slate-text">{t.boarded} of {count(t.passengers, "booked seat")} on board</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <Panel title="Works without signal" className="h-fit" note="Open your trip while you have signal. After that you can check tickets anywhere. What you tap is sent when the signal comes back.">
          <div className="mt-3">{status}</div>
        </Panel>
      </div>
    );
  }

  const { from, to } = ends(trip.label);
  const tone = result?.tone;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-6">
      <div className="grid min-w-0 content-start gap-4">
        <Panel>
          <button type="button" onClick={() => { setTrip(null); setResult(null); setScanning(false); }} className="-ml-1 -mt-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><ArrowLeft size={18} aria-hidden="true" /> Other buses</button>
          <div className="flex items-start gap-4">
            <p className="flex-none text-[36px] font-extrabold leading-none tracking-[-0.04em] tabular-nums text-navy">{trip.departureTime ?? "--:--"}</p>
            <p className="min-w-0 leading-tight"><span className="block text-[15px] text-slate-text">{dayName(trip.travelDate)}{from ? `, ${from} to` : ""}</span><span className="block text-lg font-extrabold [overflow-wrap:anywhere]">{to}</span></p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#e6ebf3] pt-3.5">
            <p className="leading-tight"><span className="block text-2xl font-extrabold tabular-nums text-navy">{boardedSeats} of {expectedSeats}</span><span className="text-sm text-slate-text">seats on board</span></p>
            <p className="leading-tight"><span className="block text-2xl font-extrabold tabular-nums text-navy">{formatMwk(cashTaken)}</span><span className="text-sm text-slate-text">cash you took</span></p>
          </div>
          <div aria-hidden="true" className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#dfe7f2]"><div className="h-full rounded-full bg-[#168c4b] transition-[width]" style={{ width: `${expectedSeats ? (boardedSeats / expectedSeats) * 100 : 0}%` }} /></div>
          <div className="mt-3.5">{status}</div>
        </Panel>

        {error && <Say tone="wait">{error}</Say>}

        {result && (
          <section role="status" className={`rounded-[20px] p-5 ${tone === "ok" ? "bg-[#0f6b38] text-white" : tone === "warn" ? "bg-[#ffcb6b] text-navy-midnight" : "bg-red-700 text-white"}`}>
            <p className="flex items-center gap-2.5 text-[26px] font-extrabold leading-tight tracking-[-0.02em]">
              {tone === "ok" ? <Check size={30} strokeWidth={3.2} aria-hidden="true" /> : tone === "bad" ? <X size={30} strokeWidth={3.2} aria-hidden="true" /> : null}
              {tone === "ok" ? "Get on" : result.tone === "bad" ? result.title : "Already on board"}
            </p>
            {resultPassenger && (
              <p className="mt-2 text-lg font-bold leading-snug">
                {resultPassenger.name}<span className="block text-[32px] font-extrabold leading-tight tracking-[-0.02em]">{seatText(resultPassenger)}</span>
                {resultPassenger.getsOff ? <span className="block text-base">Gets off at {resultPassenger.getsOff}</span> : null}
              </p>
            )}
            {"note" in result && result.note && <p className="mt-2 text-base leading-snug">{result.note}</p>}
            {resultPassenger && result.tone !== "bad" && (
              farePaid(resultPassenger) ? (
                <p className="mt-2 text-base font-bold">{resultPassenger.fareStatus === "paid" ? "The fare is paid" : "Cash received"}</p>
              ) : (
                <button type="button" onClick={() => queue("cash", resultPassenger)} className="mt-4 min-h-14 w-full rounded-xl bg-white px-4 text-lg font-extrabold text-navy-midnight focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange">I took {formatMwk(fareDue(resultPassenger))} in cash</button>
              )
            )}
          </section>
        )}

        {scanning ? (
          <QrScanner onCode={handleInput} onClose={() => setScanning(false)} />
        ) : (
          <button type="button" onClick={() => { setResult(null); setScanning(true); }} className={`${primaryButton} min-h-[64px] w-full !text-lg`}><ScanLine size={26} strokeWidth={2.4} aria-hidden="true" /> Scan a ticket</button>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) handleInput(typed);
            setTyped("");
          }}
          className="flex gap-2"
        >
          <input className={fieldInput} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type the booking number" aria-label="Booking number" autoCapitalize="characters" />
          <button type="submit" className={`${smallPlain} min-h-[50px]`}>Check</button>
        </form>
      </div>

      <Panel title="Passengers">
        <div className="mt-3 grid gap-3">
          <Choice label="Which passengers" value={filter} onChange={setFilter} options={[{ value: "waiting", label: "Waiting" }, { value: "boarded", label: "On board" }, { value: "all", label: "All" }]} />
          <input className={fieldInput} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, booking number or seat" aria-label="Find a passenger" />
        </div>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-[15px] text-slate-text">{search.trim() ? "Nobody by that name here." : filter === "waiting" ? (expectedSeats ? "Everyone is on board." : "No paid seats on this trip yet.") : "Nobody here yet."}</p>
        ) : (
          <ul className="mt-1 divide-y divide-[#e6ebf3]">
            {shown.map((p) => {
              const check = checkBoarding(p);
              return (
                <li key={p.bookingId} className="py-3.5 sm:flex sm:items-center sm:gap-4">
                  <div className="flex flex-1 items-start justify-between gap-3 sm:items-center">
                    <div className="min-w-0">
                      <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{p.name}</p>
                      <p className="text-[15px] leading-snug text-slate-text">{[seatText(p), p.boardingStop, p.getsOff && `gets off at ${p.getsOff}`, p.office && "bought at your office"].filter(Boolean).join(", ")}</p>
                      {check.ok && !farePaid(p) && <p className="text-[15px] font-bold leading-snug text-orange-text">Collect {formatMwk(fareDue(p))}</p>}
                    </div>
                    {!check.ok ? <Tag tone="bad">{p.status === "Cancelled" ? "Cancelled" : "Seat not paid"}</Tag> : p.boardedAt ? <Tag tone="good">On board</Tag> : farePaid(p) ? <Tag tone="good">{p.fareStatus === "paid" ? "Fare paid" : "Paid in cash"}</Tag> : null}
                  </div>
                  {check.ok && (!p.boardedAt || !farePaid(p)) && (
                    <div className="mt-2.5 flex gap-2 sm:mt-0">
                      {!p.boardedAt && <button type="button" onClick={() => { queue("board", p); setResult({ tone: "ok", passenger: { ...p, boardedAt: new Date().toISOString() } }); }} className={`${smallNavy} flex-1 sm:min-w-24 sm:flex-none`}>Get on</button>}
                      {!farePaid(p) && <button type="button" onClick={() => queue("cash", p)} className={`${smallPlain} flex-1 whitespace-nowrap sm:flex-none`}>I took the cash</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
