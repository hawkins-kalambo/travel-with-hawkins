"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, MessageCircle, Phone } from "lucide-react";
import { authFetch } from "@/lib/auth";
import type { AdminTrip } from "@/lib/adminTrips";
import { whatsAppLink } from "@/lib/ambassadorEarnings";
import { formatMwk } from "@/lib/currency";
import { count, dayName, longDay, Panel, Say, textLink, today, Waiting } from "@/app/components/portal/look";
import { useAdmin, type QueueGroup } from "../_components/AdminProvider";
import PageTop from "../_components/PageTop";
import SeatDays from "../_components/SeatDays";
import TripBoard from "../_components/TripBoard";
import BookingOverview from "./BookingOverview";

const SHOWN = 3;

/** One kind of waiting work: how many, what, and the first few to open. */
function Work({ group }: { group: QueueGroup }) {
  const [all, setAll] = useState(false);
  const entries = all ? group.entries : group.entries.slice(0, SHOWN);
  const more = group.count - entries.length;
  if (group.failed) return <li className="flex items-center justify-between gap-4 border-t border-[#e6ebf3] px-5 py-4 first:border-0 sm:px-7"><p className="text-base font-bold text-slate-text">{group.title}</p><Link href={group.href} className={textLink}>Open the page</Link></li>;
  return (
    <li className="grid grid-cols-[44px_minmax(0,1fr)] border-t border-[#e6ebf3] px-5 py-4 first:border-0 sm:grid-cols-[60px_minmax(0,1fr)] sm:px-7">
      <p aria-hidden="true" className={`text-[30px] font-extrabold leading-none tracking-[-0.04em] tabular-nums sm:text-[36px] ${group.tone === "urgent" ? "text-orange-text" : "text-navy"}`}>{group.count}</p>
      <div className="min-w-0">
        <h3 className="text-[17px] font-extrabold leading-snug"><span className="sr-only">{group.count} </span>{group.title.replace(/^\d+ /, "").replace(/^./, (letter) => letter.toUpperCase())}</h3>
        <ul className="mt-1">
          {entries.map((entry, index) => (
            <li key={`${entry.href}-${index}`} className="flex items-center gap-1">
              <Link href={entry.href} className="group -mx-2 flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 transition hover:bg-[#f4f8fd] focus-visible:outline-2 focus-visible:outline-orange">
                <span className="min-w-0 flex-1"><span className="block text-base font-semibold leading-snug [overflow-wrap:anywhere]">{entry.label}</span>{entry.detail && <span className="block text-sm leading-snug text-slate-text [overflow-wrap:anywhere]">{entry.detail}</span>}</span>
                {!entry.phone && <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#8da2c2]" />}
              </Link>
              {entry.phone && (
                <>
                  <a href={`tel:${entry.phone}`} aria-label={`Call ${entry.label}`} className="grid h-11 w-11 flex-none place-items-center rounded-xl text-navy transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"><Phone size={20} aria-hidden="true" /></a>
                  <a href={whatsAppLink("Hello, this is Travel with Hawkins.", entry.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${entry.label}`} className="-mr-2 grid h-11 w-11 flex-none place-items-center rounded-xl text-[#0f6b38] transition hover:bg-[#e6f4ec] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"><MessageCircle size={20} aria-hidden="true" /></a>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-x-5">
          {!all && group.entries.length > SHOWN && <button type="button" onClick={() => setAll(true)} className={textLink}>{more > group.entries.length - SHOWN ? "Show more" : `Show ${group.entries.length - SHOWN} more`}</button>}
          {(more > 0 || !group.entries.length) && (all || group.entries.length <= SHOWN) && <Link href={group.href} className={textLink}>{group.action}</Link>}
        </div>
      </div>
    </li>
  );
}

/** Today: what is waiting, the buses, and how sales are going. */
export default function AdminTodayPage() {
  const { role, name, work, workError } = useAdmin();
  const [board, setBoard] = useState<{ trips: AdminTrip[]; nextDay: string | null } | null>(null);
  const [boardError, setBoardError] = useState("");
  const [figures, setFigures] = useState(false);
  const now = today();
  const global = role === "super_admin" || role === "admin";

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const result = await (await authFetch("/api/admin/trips?days=2", { cache: "no-store" })).json();
        if (cancelled) return;
        if (result.success) { setBoard(result); setBoardError(""); } else setBoardError(result.error);
      } catch {
        if (!cancelled) setBoardError("We could not reach the server.");
      }
    };
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => { cancelled = true; window.clearTimeout(first); window.clearInterval(id); };
  }, []);

  if (!role) return <Panel><Waiting>Opening your page</Waiting></Panel>;

  const groups = work?.groups ?? [];
  const urgent = groups.filter((group) => group.tone === "urgent");
  const review = groups.filter((group) => group.tone === "review");
  const later = groups.filter((group) => group.tone === "info");
  const people = urgent.reduce((total, group) => total + group.count, 0);
  const trips = (board?.trips ?? []).filter((trip) => !trip.company.test);
  const days = [now, ...new Set(trips.map((trip) => trip.travelDate))].filter((day, index, list) => list.indexOf(day) === index).slice(0, 2);
  const summary = work?.summary;
  const first = name.includes("@") ? "" : name.split(" ")[0];

  const buses = (
    <section aria-label="Buses" className="order-2 overflow-hidden rounded-[20px] bg-navy text-white">
      {boardError && <p role="alert" className="px-5 py-5 text-[15px] font-semibold sm:px-7">{boardError}</p>}
      {!boardError && !board && <p role="status" className="px-5 py-8 text-center text-[15px] text-[#dbe4f2]">Loading the buses</p>}
      {board && days.map((day) => {
        const list = trips.filter((trip) => trip.travelDate === day);
        return (
          <div key={day} className="border-t border-white/12 first:border-0">
            <div className="flex items-baseline justify-between gap-4 px-4 pb-1 pt-4 sm:px-6"><h2 className="text-lg font-extrabold tracking-[-0.01em]">{day === now ? "Buses today" : `Buses ${dayName(day).toLowerCase()}`}</h2>{list.length > 0 && <span className="text-[15px] font-semibold tabular-nums text-[#dbe4f2]">{count(list.length, "bus", "buses")}</span>}</div>
            {list.length ? <TripBoard trips={list} dark /> : <p className="px-4 pb-5 pt-0.5 text-[15px] leading-relaxed text-[#dbe4f2] sm:px-6">No bus today.{trips.length ? "" : board.nextDay ? ` The next one is on ${longDay(board.nextDay)}.` : " No trips are on sale now."}</p>}
          </div>
        );
      })}
      <Link href="/admin/trips" className="flex min-h-[52px] items-center justify-between border-t border-white/12 px-4 text-[15px] font-bold transition hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange sm:px-6">All trips <ChevronRight size={20} aria-hidden="true" /></Link>
    </section>
  );

  if (!global) return <><PageTop title={first ? `Hello, ${first}` : "Today"} note={longDay(now)} /><div className="grid gap-5 lg:gap-7">{buses}<BookingOverview /></div></>;

  return (
    <>
      <PageTop title={first ? `Hello, ${first}` : "Today"} note={<>{longDay(now)}. {work ? people ? <span className="font-bold text-navy-midnight">{people === 1 ? "1 thing needs you now." : `${people} things need you now.`}</span> : "Nobody is waiting for you." : ""}</>} />
      {workError && <div className="mb-5"><Say tone="bad">{workError}</Say></div>}
      <div className="grid items-start gap-5 lg:gap-7 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="contents xl:grid xl:min-w-0 xl:gap-7">
          {!work && !workError && <Panel><Waiting>Looking for what is waiting</Waiting></Panel>}
          {work && groups.length === 0 && <Panel title="All clear" note="No messages, requests or checks are waiting. New ones show here by themselves." />}
          {([["Do these now", urgent, "order-1"], ["To check", review, "order-3"], ["Coming up", later, "order-4"]] as const).map(([title, list, order]) => list.length > 0 && (
            <section key={title} className={`${order} min-w-0 overflow-hidden rounded-[20px] bg-white pt-5 shadow-[0_4px_14px_rgba(11,25,49,0.07)] sm:pt-6`}>
              <h2 className="px-5 text-[15px] font-bold text-slate-text sm:px-7">{title}</h2>
              <ul>{list.map((group) => <Work key={group.key} group={group} />)}</ul>
            </section>
          ))}
        </div>
        <div className="contents xl:grid xl:min-w-0 xl:gap-7">
          {buses}
          {summary && work && (
            <Panel title="Bookings" className="order-5">
              <div className="mt-3"><SeatDays days={work.days} /></div>
              <dl className="mt-5 grid gap-2.5 border-t border-[#e6ebf3] pt-4">
                {[["Bookings, last 7 days", summary.bookingsWeek.toLocaleString("en-US")], ["Booking fees paid, last 7 days", formatMwk(summary.feesWeek)], ["Buses on sale, next 7 days", summary.tripsNextWeek.toLocaleString("en-US")], ["Seats sold on them", summary.seatsSoldNextWeek.toLocaleString("en-US")]].map(([label, value]) => <div key={label} className="flex items-baseline justify-between gap-4"><dt className="text-[15px] text-slate-text">{label}</dt><dd className="whitespace-nowrap text-base font-extrabold tabular-nums">{value}</dd></div>)}
              </dl>
              <button type="button" aria-expanded={figures} onClick={() => setFigures(!figures)} className={`${textLink} mt-3`}>{figures ? "Hide all figures" : "See all figures"}</button>
            </Panel>
          )}
        </div>
      </div>
      {figures && <div className="mt-5 lg:mt-7"><BookingOverview /></div>}
    </>
  );
}
