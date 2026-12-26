"use client";

import { ChevronRight } from "lucide-react";
import { primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { BusFill, BusKey, count, dayName, daysFromNow, ends, Panel, textLink, toWords, Waiting } from "./look";
import ReviewsCard from "./ReviewsCard";
import SetupGuide from "./SetupGuide";
import type { Step } from "./setupSteps";
import type { Overview, PortalTab } from "./types";

type Trip = Overview["upcoming"][number];
type ToDo = { text: string; note: string; tab: PortalTab };

/** Everything the company should act on now, most urgent first. */
export function toDoList(overview: Overview, unread: number, can: (tab: PortalTab) => boolean): ToDo[] {
  const { checklist: c, papers, transfersWaiting = 0, lastTripDate } = overview;
  const list: (ToDo | false | undefined)[] = [
    transfersWaiting > 0 && { text: `Answer ${count(transfersWaiting, "paid trip")}`, note: "Say yes with a driver and vehicle, or pass it on", tab: "services" },
    papers && papers.expired > 0 && { text: `Renew ${count(papers.expired, "paper")}`, note: "They have run out", tab: "company" },
    c.routesToFix > 0 && { text: `Fix ${count(c.routesToFix, "route")}`, note: "Our note says what to change", tab: "routes" },
    unread > 0 && { text: `Read ${count(unread, "new message")}`, note: "From Travel with Hawkins", tab: "messages" },
    Boolean(lastTripDate) && daysFromNow(lastTripDate!) < 8 && { text: "Add more trips", note: `Your last trip on sale is ${dayName(lastTripDate!).replace(/^T/, "t")}`, tab: "add-trips" },
    papers && papers.expiring > 0 && { text: `Renew ${count(papers.expiring, "paper")} soon`, note: "They run out within 30 days", tab: "company" },
  ];
  return list.filter((item): item is ToDo => Boolean(item)).filter((item) => can(item.tab === "add-trips" ? "timetable" : item.tab));
}

/** The next bus to leave, as large as the clock at the depot. */
function NextTrip({ trip, canBoard, onBoard, onOpen }: { trip: Trip; canBoard: boolean; onBoard: () => void; onOpen?: () => void }) {
  const { from, to } = ends(trip.label);
  const soon = daysFromNow(trip.travelDate) <= 1;
  const kept = trip.seatsKept ?? 0;
  const free = Math.max(0, trip.capacity - trip.seatsSold - kept);
  const aboard = trip.seatsOnBoard ?? 0;
  return (
    <Panel>
      <p className="text-[15px] font-bold text-orange-text">Next to leave, {dayName(trip.travelDate).replace(/^T/, "t")}</p>
      <div className="mt-2 flex items-start gap-4 sm:gap-6">
        <p className="flex-none text-[44px] font-extrabold leading-[0.95] tracking-[-0.04em] tabular-nums text-navy sm:text-[56px]">{trip.departureTime ?? "No time"}</p>
        <div className="min-w-0 pt-0.5">
          <p className="text-[15px] leading-tight text-slate-text">{from ? `${from} to` : "To"}</p>
          <p className="text-xl font-extrabold leading-tight tracking-[-0.01em] [overflow-wrap:anywhere] sm:text-2xl">{to}</p>
        </div>
      </div>
      <BusFill capacity={trip.capacity} booked={trip.seatsSold} onBoard={aboard} kept={kept} className="mt-5" />
      <p className="mt-3 text-lg font-extrabold leading-tight">{trip.seatsSold} of {trip.capacity} seats taken</p>
      <BusKey booked={trip.seatsSold} onBoard={aboard} free={free} kept={kept} />
      {(canBoard || onOpen) && (
        <div className="mt-5 grid gap-2.5 sm:flex">
          {canBoard && soon && <button type="button" onClick={onBoard} className={primaryButton}>Board passengers</button>}
          {onOpen && <button type="button" onClick={onOpen} className={secondaryButton}>See passengers</button>}
        </div>
      )}
    </Panel>
  );
}

/** The trips after it, like the board on the wall of a bus station. */
function DepartureBoard({ trips, onOpen, more }: { trips: Trip[]; onOpen?: (id: string) => void; more?: () => void }) {
  const days = [...new Set(trips.map((trip) => trip.travelDate))];
  return (
    <section aria-labelledby="then" className="overflow-hidden rounded-[20px] bg-navy-midnight text-white shadow-[0_4px_14px_rgba(11,25,49,0.16)]">
      <h2 id="then" className="px-5 pb-1 pt-5 text-lg font-extrabold leading-tight sm:px-7">After that</h2>
      {days.map((day) => (
        <div key={day}>
          <h3 className="px-5 pb-1 pt-3 text-[15px] font-semibold text-[#c3cfe1] sm:px-7">{dayName(day)}</h3>
          <ul>
            {trips.filter((trip) => trip.travelDate === day).map((trip) => {
              const row = (
                <>
                  <span className="w-[68px] flex-none text-[22px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-orange-bright">{trip.departureTime ?? "--:--"}</span>
                  <span className="min-w-0 flex-1 text-base font-bold leading-snug [overflow-wrap:anywhere]">{toWords(trip.label)}</span>
                  <span className="flex-none text-right text-[15px] tabular-nums"><span className="font-bold">{trip.seatsSold}</span><span className="text-[#c3cfe1]"> of {trip.capacity}</span></span>
                </>
              );
              return (
                <li key={trip.id} className="border-t border-white/10 first:border-0">
                  {onOpen ? (
                    <button type="button" onClick={() => onOpen(trip.id)} className="flex min-h-[60px] w-full items-center gap-3 px-5 py-2.5 text-left transition hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange sm:px-7">{row}</button>
                  ) : (
                    <div className="flex min-h-[60px] items-center gap-3 px-5 py-2.5 sm:px-7">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {more ? <button type="button" onClick={more} className="mt-1 flex min-h-14 w-full items-center justify-between border-t border-white/10 px-5 text-left text-base font-bold transition hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange sm:px-7">See all trips <ChevronRight size={20} aria-hidden="true" /></button> : <div className="h-3" />}
    </section>
  );
}

export default function TodayTab({
  overview,
  steps,
  unread,
  hasBuses,
  can,
  onGo,
  onOpenTrip,
}: {
  overview: Overview | null;
  steps: Step[];
  unread: number;
  hasBuses: boolean;
  can: (tab: PortalTab) => boolean;
  onGo: (tab: PortalTab) => void;
  onOpenTrip: (id: string) => void;
}) {
  if (!overview) return <Panel><Waiting>Loading your day</Waiting></Panel>;
  const [next, ...later] = overview.upcoming;
  const toDo = toDoList(overview, unread, can);
  const settingUp = steps.some((step) => !step.done);
  const open = can("bookings") ? onOpenTrip : undefined;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-6">
      <div className="contents lg:grid lg:content-start lg:gap-6">
        {next && <NextTrip trip={next} canBoard={can("boarding")} onBoard={() => onGo("boarding")} onOpen={open && (() => open(next.id))} />}
        {settingUp && <SetupGuide steps={steps} onGo={onGo} />}
        {!next && !settingUp && (
          <Panel title="No trips on sale" note="Travellers can't book with you until you add trips.">
            {can("timetable") && <button type="button" onClick={() => onGo("add-trips")} className={`${primaryButton} mt-4`}>Add trips</button>}
          </Panel>
        )}
        {later.length > 0 && <div className="order-1 lg:order-none"><DepartureBoard trips={later} onOpen={open} more={can("timetable") ? () => onGo("timetable") : undefined} /></div>}
      </div>
      <div className="contents lg:grid lg:content-start lg:gap-6">
        {(toDo.length > 0 || !settingUp) && (
          <Panel title="For you to do">
            {toDo.length === 0 ? (
              <p className="mt-1 text-[15px] leading-relaxed text-slate-text">Nothing right now. We tell you here when something needs you.</p>
            ) : (
              <ul className="-mx-2 mt-1.5 divide-y divide-[#e6ebf3]">
                {toDo.map((item) => (
                  <li key={item.text}>
                    <button type="button" onClick={() => onGo(item.tab)} className="flex min-h-16 w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-bold leading-snug">{item.text}</span>
                        <span className="block text-sm leading-snug text-slate-text">{item.note}</span>
                      </span>
                      <ChevronRight size={19} aria-hidden="true" className="flex-none text-[#8da2c2]" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {hasBuses && <div className="order-2 lg:order-none"><ReviewsCard /></div>}
        {settingUp && (
          <Panel title="Need a hand?" note="Write to us about any step. We answer here and by SMS.">
            <button type="button" onClick={() => onGo("messages")} className={`${textLink} mt-1`}>Send a message</button>
          </Panel>
        )}
      </div>
    </div>
  );
}
