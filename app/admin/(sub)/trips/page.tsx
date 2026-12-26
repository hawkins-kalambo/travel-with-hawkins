"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { addDays, type AdminTrip } from "@/lib/adminTrips";
import { shortPlace } from "@/lib/ambassadorEarnings";
import { fieldInput, fieldLabel, secondaryButton } from "@/app/components/booking/styles";
import { count, dayName, longDay, Panel, Say, shortDay, smallPlain, textLink, today, Waiting } from "@/app/components/portal/look";
import PageTop from "@/app/admin/_components/PageTop";
import TripBoard, { takenSeats } from "@/app/admin/_components/TripBoard";

const DAYS = 7;
type Data = { from: string; to: string; trips: AdminTrip[]; nextDay: string | null };
const isDay = (value: string | null): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));
const road = (trip: AdminTrip) => [shortPlace(trip.from), shortPlace(trip.to)].filter(Boolean).join(" to ");
const step = "grid h-12 w-11 flex-none place-items-center rounded-xl text-navy transition hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40";

/** Every bus of every company, a week at a time. */
export default function AdminTripsPage() {
  const now = today();
  const [from, setFrom] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [company, setCompany] = useState("");
  const [route, setRoute] = useState("");
  const [tests, setTests] = useState(false);

  // The week is in the address, so it can be sent to someone and survives going back.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      setFrom(isDay(params.get("from")) ? params.get("from")! : today());
      if (isDay(params.get("day"))) setDay(params.get("day"));
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  const go = (start: string, one: string | null) => {
    setFrom(start);
    setDay(one);
    const params = new URLSearchParams({ ...(start === now ? {} : { from: start }), ...(one ? { day: one } : {}) }).toString();
    window.history.replaceState(null, "", `${window.location.pathname}${params ? `?${params}` : ""}`);
  };

  const load = useCallback(async () => {
    if (!from) return;
    try {
      const result = await (await authFetch(`/api/admin/trips?from=${from}&days=${DAYS}`, { cache: "no-store" })).json();
      if (!result.success) return setError(result.error || "We could not load the trips.");
      setData(result);
      setError("");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, [from]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [load]);

  const fresh = data?.from === from ? data : null;
  const all = useMemo(() => (fresh?.trips ?? []).filter((trip) => tests || !trip.company.test), [fresh, tests]);
  const hidden = (fresh?.trips ?? []).filter((trip) => trip.company.test).length;
  const companies = [...new Map(all.map((trip) => [trip.company.id ?? "none", trip.company.name])).entries()];
  const roads = [...new Set(all.map(road))].sort();
  const shown = all.filter((trip) => (!company || (trip.company.id ?? "none") === company) && (!route || road(trip) === route));
  const week = from ? Array.from({ length: DAYS }, (_, i) => addDays(from, i)) : [];
  const listed = week.filter((date) => (!day || date === day) && shown.some((trip) => trip.travelDate === date));

  return (
    <>
      <PageTop title="Trips" note="Every bus of every company, and who is on it" />
      <div className="grid gap-4 lg:gap-6">
        <section aria-label="Choose a day" className="rounded-[20px] bg-[#e4ecf7] p-2 sm:p-2.5">
          <div className="flex items-center justify-between gap-1">
            <button type="button" aria-label="Earlier week" onClick={() => go(addDays(from, -DAYS), null)} className={step}><ChevronLeft size={22} aria-hidden="true" /></button>
            <label className="relative min-w-0 text-center"><span className="block truncate text-base font-extrabold text-navy">{from ? `${shortDay(from)} to ${shortDay(addDays(from, DAYS - 1))}` : ""}</span><span className="text-sm font-semibold text-[#43566a] underline decoration-[#8da2c2] underline-offset-2">Go to a date</span><input type="date" aria-label="Go to a date" value={day ?? from} onChange={(event) => { if (isDay(event.target.value)) go(event.target.value, null); }} onClick={(event) => event.currentTarget.showPicker?.()} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
            <button type="button" aria-label="Later week" onClick={() => go(addDays(from, DAYS), null)} className={step}><ChevronRight size={22} aria-hidden="true" /></button>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {week.map((date) => {
              const buses = shown.filter((trip) => trip.travelDate === date && trip.status !== "cancelled");
              const seats = buses.reduce((sum, trip) => sum + takenSeats(trip), 0);
              const room = buses.reduce((sum, trip) => sum + (trip.capacity ?? 0), 0);
              const on = day === date;
              return (
                <button key={date} type="button" aria-pressed={on} onClick={() => go(from, on ? null : date)} aria-label={`${longDay(date)}: ${count(buses.length, "bus", "buses")}, ${count(seats, "seat")} taken`} className={`flex flex-col items-center gap-1 rounded-xl px-0.5 pb-2 pt-1.5 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${on ? "bg-navy text-white" : "bg-white/70 hover:bg-white"}`}>
                  <span className={`text-[13px] font-semibold leading-tight ${on ? "text-[#dbe4f2]" : date === now ? "text-orange-text" : "text-[#43566a]"}`}>{date === now ? "Today" : shortDay(date).slice(0, 3)}</span>
                  <span className="text-xl font-extrabold leading-none tabular-nums">{Number(date.slice(8))}</span>
                  <span aria-hidden="true" className={`flex h-1.5 w-[70%] overflow-hidden rounded-full ${buses.length ? (on ? "bg-white/25" : "bg-[#c2cedf]") : "bg-transparent"}`}><span className={on ? "bg-[#7fb2ff]" : "bg-[#2a5bb8]"} style={{ width: `${room ? Math.min(100, (seats / room) * 100) : 0}%` }} /></span>
                  <span className={`text-[13px] leading-tight ${on ? "text-[#dbe4f2]" : "text-[#43566a]"}`}><span className="sm:hidden">{buses.length || "-"}</span><span className="hidden sm:inline">{buses.length ? count(buses.length, "bus", "buses") : "No bus"}</span></span>
                </button>
              );
            })}
          </div>
        </section>

        {error && <Say tone="bad">{error}</Say>}
        {(companies.length > 1 || roads.length > 1) && (
          <div className="grid grid-cols-2 gap-3 lg:max-w-2xl">
            {companies.length > 1 && <label><span className={fieldLabel}>Company</span><select value={company} onChange={(event) => setCompany(event.target.value)} className={fieldInput}><option value="">All companies</option>{companies.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
            {roads.length > 1 && <label><span className={fieldLabel}>Road</span><select value={route} onChange={(event) => setRoute(event.target.value)} className={fieldInput}><option value="">All roads</option>{roads.map((one) => <option key={one}>{one}</option>)}</select></label>}
          </div>
        )}

        {!fresh && !error && <Panel><Waiting>Loading the trips</Waiting></Panel>}
        {fresh && listed.length === 0 && (
          <Panel title={day ? `No bus on ${longDay(day)}` : "No bus on these days"} note={fresh.nextDay ? `The next one is on ${longDay(fresh.nextDay)}.` : from >= now ? "No later trips are on sale. Bus companies add trips in their own portal. A university road gets its trip when the first student books." : undefined}>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {fresh.nextDay && <button type="button" onClick={() => go(fresh.nextDay!, null)} className={secondaryButton}>Go to {shortDay(fresh.nextDay)}</button>}
              {(company || route || day) && <button type="button" onClick={() => { setCompany(""); setRoute(""); go(from, null); }} className={smallPlain}>Show the whole week</button>}
            </div>
          </Panel>
        )}
        {listed.map((date) => (
          <section key={date} aria-label={longDay(date)}>
            <h2 className="mb-2 flex items-baseline justify-between gap-4 px-1 text-lg font-extrabold tracking-[-0.01em] text-navy">{dayName(date, true)}<span className="text-[15px] font-semibold tracking-normal text-slate-text">{count(shown.filter((trip) => trip.travelDate === date).reduce((sum, trip) => sum + (trip.status === "cancelled" ? 0 : takenSeats(trip)), 0), "seat")} taken</span></h2>
            <div className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]"><TripBoard trips={shown.filter((trip) => trip.travelDate === date)} /></div>
          </section>
        ))}
        {hidden > 0 && <p className="px-1 text-[15px] leading-relaxed text-slate-text">{tests ? "Test companies are shown." : `${count(hidden, "trip")} of test companies ${hidden === 1 ? "is" : "are"} left out.`} <button type="button" onClick={() => setTests(!tests)} className={textLink}>{tests ? "Leave them out" : "Show them"}</button></p>}
      </div>
    </>
  );
}
