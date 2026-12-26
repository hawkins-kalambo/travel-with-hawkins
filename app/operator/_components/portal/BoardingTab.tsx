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
import { buttonPrimary, buttonSecondary, Card, inputClass, Notice, PageHeading } from "./ui";

type Trip = { id: string; label: string; travelDate: string; departureTime: string | null; capacity: number; passengers: number; boarded: number };
type ScanResult =
  | { tone: "ok"; passenger: BoardingPassenger; note?: string }
  | { tone: "warn"; passenger: BoardingPassenger; note: string }
  | { tone: "bad"; title: string; note: string; passenger?: BoardingPassenger };

function dayLabel(date: string, today: string | null) {
  if (date === today) return "Today";
  const d = new Date(`${date}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" }) : "";

const seatText = (p: BoardingPassenger) => (p.seatNumbers.length ? `Seat ${p.seatNumbers.join(", ")}` : `${p.seats} seat${p.seats === 1 ? "" : "s"}`);

/**
 * Conductor mode: choose a trip, scan tickets (or type a booking ID), mark
 * cash fares as received. The trip's list is kept on the phone, so this keeps
 * working with no signal; taps are sent when the signal comes back.
 */
export default function BoardingTab() {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [today, setToday] = useState<string | null>(null);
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
          setToday(data.today);
          return;
        }
        setError(data?.error || "Couldn't load trips");
      } catch {
        setError("No signal. Showing the trip lists saved on this phone.");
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
        setError(`No signal. Using the list saved at ${clock(saved.savedAt)}.`);
      } else {
        setError("No signal, and this trip's list isn't saved on this phone yet. Open it once while you have signal.");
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
        setResult({ tone: "bad", title: "Not a Travel with Hawkins ticket", note: "Scan the QR code on the ticket, or type the booking ID (it starts with BK-)." });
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

  const status = (
    <p className={`text-xs font-semibold ${online ? "text-green-700" : "text-amber-700"}`}>
      {online ? "● Online" : "● No signal: taps are saved on this phone"}
      {pending.length > 0 && ` · ${pending.length} waiting to send${syncing ? "…" : ""}`}
    </p>
  );

  if (!trip) {
    return (
      <div className="space-y-5">
        <PageHeading title="Boarding" subtitle="Scan tickets as passengers get on, and record cash fares. Open the trip while you have signal; it keeps working offline." />
        {status}
        {error && <Notice tone="info">{error}</Notice>}
        <Card title="Choose the trip">
          {!trips ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : trips.length === 0 ? (
            <p className="text-sm text-slate-600">No trips from yesterday to tomorrow. Add trips in Timetable.</p>
          ) : (
            <ul className="space-y-2">
              {trips.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => openTrip(t)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-navy">
                    <span className="w-16 shrink-0">
                      <span className="block text-lg font-extrabold text-navy">{t.departureTime ?? "--:--"}</span>
                      <span className="block text-xs text-slate-500">{dayLabel(t.travelDate, today)}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-900">{t.label}</span>
                      {t.capacity > 0 && (
                        <span className="block text-xs text-slate-600">
                          {t.boarded} of {t.passengers} booked seats boarded
                        </span>
                      )}
                    </span>
                    <span className="text-sm font-semibold text-navy">Open →</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={() => { setTrip(null); setResult(null); setScanning(false); }} className="text-sm font-semibold text-navy hover:underline">
            ← Trips
          </button>
          <h1 className="mt-1 text-xl font-bold text-navy">
            {trip.label} · {trip.departureTime ?? ""}
          </h1>
          <p className="text-sm text-slate-600">{dayLabel(trip.travelDate, today)} · list saved {clock(trip.savedAt)}</p>
          {status}
        </div>
        <div className="flex gap-4 text-right">
          <div>
            <p className="text-2xl font-bold text-navy">{boardedSeats}/{expectedSeats}</p>
            <p className="text-xs text-slate-600">seats boarded</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-navy">{formatMwk(cashTaken)}</p>
            <p className="text-xs text-slate-600">cash fares</p>
          </div>
        </div>
      </div>

      {error && <Notice tone="info">{error}</Notice>}

      {scanning ? (
        <QrScanner onCode={handleInput} onClose={() => setScanning(false)} />
      ) : (
        <button type="button" onClick={() => { setResult(null); setScanning(true); }} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-navy text-base font-bold text-white">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8" />
          </svg>
          Scan tickets
        </button>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) handleInput(typed);
          setTyped("");
        }}
        className="flex gap-2"
      >
        <input className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type the booking ID" aria-label="Booking ID" autoCapitalize="characters" />
        <button type="submit" className={buttonSecondary}>Check</button>
      </form>

      {result && (
        <div
          role="status"
          className={`rounded-2xl border-2 p-4 ${result.tone === "ok" ? "border-green-500 bg-green-50" : result.tone === "warn" ? "border-amber-400 bg-amber-50" : "border-red-400 bg-red-50"}`}
        >
          <p className={`text-lg font-bold ${result.tone === "ok" ? "text-green-900" : result.tone === "warn" ? "text-amber-900" : "text-red-900"}`}>
            {result.tone === "ok" ? "✓ Boarded" : result.tone === "warn" ? "Already boarded" : `✕ ${result.title}`}
          </p>
          {resultPassenger && (
            <p className="mt-1 text-base font-semibold text-slate-900">
              {resultPassenger.name} · {seatText(resultPassenger)}
              {resultPassenger.boardingStop ? <span className="block text-sm font-normal text-slate-600">{resultPassenger.boardingStop}</span> : null}
              {resultPassenger.getsOff ? <span className="block text-base font-bold">Gets off at {resultPassenger.getsOff}</span> : null}
            </p>
          )}
          {"note" in result && result.note && <p className="mt-1 text-sm text-slate-700">{result.note}</p>}
          {resultPassenger && result.tone !== "bad" && (
            <div className="mt-3">
              {farePaid(resultPassenger) ? (
                <p className="text-sm font-semibold text-green-800">{resultPassenger.fareStatus === "paid" ? "Fare paid online" : "Cash fare received"}</p>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm font-semibold text-red-800">Collect {formatMwk(fareDue(resultPassenger))} in cash</p>
                  <button type="button" onClick={() => queue("cash", resultPassenger)} className={buttonPrimary}>
                    Cash received
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <Card
        title="Passengers"
        action={
          <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs font-semibold">
            {(["waiting", "boarded", "all"] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-md px-2.5 py-1.5 ${filter === f ? "bg-navy text-white" : "text-slate-600"}`}>
                {f === "waiting" ? "Not on yet" : f === "boarded" ? "Boarded" : "All"}
              </button>
            ))}
          </div>
        }
      >
        <input className={`${inputClass} mb-3`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, booking ID or seat" aria-label="Search passengers" />
        {shown.length === 0 ? (
          <p className="text-sm text-slate-600">{filter === "waiting" ? "Everyone with a confirmed booking is on board." : "No passengers here."}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((p) => {
              const check = checkBoarding(p);
              return (
                <li key={p.bookingId} className="flex flex-wrap items-center gap-3 py-3">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${p.boardedAt ? "bg-green-600 text-white" : check.ok ? "border-2 border-slate-300 text-slate-400" : "bg-slate-200 text-slate-500"}`} aria-hidden>
                    {p.boardedAt ? "✓" : check.ok ? "" : "–"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-600">
                      {[seatText(p), p.boardingStop, p.getsOff && `off at ${p.getsOff}`, p.bookingId].filter(Boolean).join(" · ")}
                    </p>
                    {!check.ok && <p className="text-xs font-semibold text-red-700">{p.status === "Cancelled" || p.status === "Expired" ? p.status : "Not confirmed"}</p>}
                  </div>
                  {check.ok && (
                    <div className="flex w-full items-center justify-end gap-2 pl-11 sm:w-auto sm:pl-0">
                      {farePaid(p) ? (
                        <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-800">{p.fareStatus === "paid" ? "Paid online" : "Cash"}</span>
                      ) : (
                        <button type="button" onClick={() => queue("cash", p)} className="rounded-lg border border-orange px-2.5 py-1.5 text-xs font-semibold text-orange-text">
                          Cash {formatMwk(fareDue(p))}
                        </button>
                      )}
                      {!p.boardedAt && (
                        <button type="button" onClick={() => { queue("board", p); setResult({ tone: "ok", passenger: { ...p, boardedAt: new Date().toISOString() } }); }} className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white">
                          Board
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
