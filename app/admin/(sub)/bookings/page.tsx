"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Download, Search, SlidersHorizontal, X } from "lucide-react";
import { bookingRoute, bookingsToCsv, DATE_PRESETS, dateRangeFor, GROUP_BY_OPTIONS, groupBookings, inDateRange, malawiToday, operatorName, totalsFor, type BookingContext, type DatePreset, type GroupBy } from "@/lib/adminBookingGroups";
import { bookingState, isGone, needsCompany, needsPayment } from "@/lib/adminBooking";
import { shortPlace } from "@/lib/ambassadorEarnings";
import { authFetch } from "@/lib/auth";
import type { BookingRecord } from "@/lib/bookingTypes";
import { formatMwk } from "@/lib/currency";
import { fetchAllUniversities, type ActiveUniversity } from "@/lib/universitiesClient";
import { fieldInput, fieldLabel } from "@/app/components/booking/styles";
import { Choice, count, Panel, Say, shortDay, smallPlain, Tag, textLink, Waiting } from "@/app/components/portal/look";
import PageTop from "@/app/admin/_components/PageTop";

type View = "all" | "coming" | "unpaid" | "company";
type Filters = { q: string; view: View; operator: string; group: GroupBy; dates: DatePreset; from: string; to: string; start: string; end: string; campus: string; journey: string; payment: string };
const EMPTY: Filters = { q: "", view: "all", operator: "all", group: "none", dates: "all", from: "all", to: "all", start: "", end: "", campus: "all", journey: "all", payment: "all" };
const STATUSES: [string, string][] = [["Booked", "Booked"], ["Confirmed", "Confirmed"], ["Boarding", "Boarding"], ["Departed", "On the road"], ["Arrived", "Arrived"], ["Completed", "Finished"], ["Cancelled", "Cancelled"], ["Expired", "Not paid in time"]];
const PAYMENTS: [string, string][] = [["booking_fee_paid", "Booking fee paid"], ["booking_fee_pending", "Booking fee not paid"], ["fare_paid", "Fare paid"], ["fare_pending", "Fare not paid"], ["visitor_needs_action", "Paid, but no company"]];
const PAGE = 30;
const phoneDigits = (value: unknown) => String(value ?? "").replace(/\D/g, "").replace(/^(265|0)/, "");

/** The filters live in the address, so a view can be sent to a teammate. */
function readFilters(): Filters {
  const params = new URLSearchParams(window.location.search);
  const read = { ...EMPTY };
  for (const key of Object.keys(EMPTY) as (keyof Filters)[]) {
    const value = params.get(key);
    if (value) Object.assign(read, { [key]: value });
  }
  if (!["all", "coming", "unpaid", "company"].includes(read.view)) read.view = "all";
  if (!GROUP_BY_OPTIONS.some((one) => one.value === read.group)) read.group = "none";
  if (!DATE_PRESETS.some((one) => one.value === read.dates)) read.dates = "all";
  return read;
}

function matchesPayment(booking: BookingRecord, payment: string): boolean {
  const farePaid = booking.fareStatus === "paid" || booking.fareStatus === "cash_collected";
  if (payment === "booking_fee_paid") return booking.bookingFeeStatus === "paid";
  if (payment === "booking_fee_pending") return booking.bookingFeeStatus !== "paid" && booking.bookingFeeStatus !== "refunded";
  if (payment === "fare_paid") return farePaid;
  if (payment === "fare_pending") return !farePaid && booking.fareStatus !== "refunded";
  return payment !== "visitor_needs_action" || needsCompany(booking);
}

function BookingRow({ booking, context, today }: { booking: BookingRecord; context: BookingContext; today: string }) {
  const road = bookingRoute(booking);
  const state = bookingState(booking, today);
  const time = booking.departureId ? context.departures[booking.departureId]?.departureTime?.slice(0, 5) : undefined;
  const when = booking.travelDate ? `${shortDay(booking.travelDate)}${time ? `, ${time}` : ""}` : "No date";
  return (
    <li className="border-t border-[#e6ebf3] first:border-0">
      <Link href={`/admin/bookings/${encodeURIComponent(booking.bookingId ?? "")}`} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 transition hover:bg-[#f4f8fd] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.5fr)_minmax(0,1fr)_180px_20px] lg:gap-x-6 ${isGone(booking) ? "text-[#5a6b80]" : ""}`}>
        <span className="min-w-0"><span className="block truncate text-base font-bold leading-snug">{booking.name || "Traveller"}</span><span className="hidden truncate text-sm text-slate-text lg:block">{booking.bookingId}</span></span>
        <span className="justify-self-end lg:order-4"><Tag tone={state.tone}>{state.text}</Tag></span>
        <span className="col-span-2 min-w-0 text-[15px] leading-snug lg:col-span-1"><span className="block [overflow-wrap:anywhere]">{road.from ? `${shortPlace(road.from)} to ${shortPlace(road.to)}` : shortPlace(road.to)}</span><span className="hidden truncate text-sm text-slate-text lg:block">{operatorName(booking.operatorId, context)}</span></span>
        <span className="col-span-2 text-sm leading-snug text-slate-text lg:col-span-1 lg:text-[15px] lg:text-inherit"><span className="whitespace-nowrap">{when}</span><span className="lg:block lg:text-sm lg:text-slate-text"><span className="lg:hidden">, </span>{count(booking.seats || 1, "seat")}<span className="lg:hidden">, {booking.bookingId}</span></span></span>
        <ChevronRight size={20} aria-hidden="true" className="hidden flex-none text-[#8da2c2] lg:order-5 lg:block" />
      </Link>
    </li>
  );
}

/** Every booking: find one, see who still has to pay, or look at a day. */
export default function AdminBookingsPage() {
  const [data, setData] = useState<{ bookings: BookingRecord[]; context: BookingContext; tests: Set<string> } | null>(null);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Filters | null>(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [opened, setOpened] = useState<string[]>([]);
  const [universities, setUniversities] = useState<ActiveUniversity[]>([]);
  const today = malawiToday();

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/admin/bookings", { cache: "no-store" })).json();
      if (!result.success) return setError(result.error || "We could not load the bookings.");
      setData({ bookings: result.bookings ?? [], context: { operatorNames: result.operatorNames ?? {}, departures: result.departures ?? {} }, tests: new Set(result.testOperators ?? []) });
      setError("");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const first = window.setTimeout(() => { setFilters(readFilters()); void load(); void fetchAllUniversities().then(setUniversities); }, 0);
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [load]);
  useEffect(() => {
    if (!filters) return;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value && value !== EMPTY[key as keyof Filters]) params.set(key, value);
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
  }, [filters]);

  const f = filters ?? EMPTY;
  const change = (next: Partial<Filters>) => { setFilters({ ...f, ...next }); setShown(PAGE); };
  const bookings = useMemo(() => data?.bookings ?? [], [data]);
  const context = data?.context ?? { operatorNames: {}, departures: {} };

  const narrowed = useMemo(() => {
    const words = f.q.trim().toLowerCase();
    const digits = phoneDigits(f.q);
    const range = dateRangeFor(f.dates, today, { from: f.start, to: f.end });
    return bookings.filter((booking) => {
      if (f.operator !== "all" && (booking.operatorId ?? "none") !== f.operator) return false;
      if (f.campus !== "all" && booking.universityId !== f.campus) return false;
      if (f.journey !== "all" && booking.status !== f.journey) return false;
      if (!matchesPayment(booking, f.payment)) return false;
      if (!inDateRange(booking.travelDate, range)) return false;
      if (f.from !== "all" || f.to !== "all") {
        const road = bookingRoute(booking);
        if ((f.from !== "all" && road.from !== f.from) || (f.to !== "all" && road.to !== f.to)) return false;
      }
      if (!words) return true;
      return [booking.name, booking.studentId, booking.destination, booking.tripId, booking.bookingId, booking.email].some((value) => String(value ?? "").toLowerCase().includes(words)) || (digits.length >= 3 && phoneDigits(booking.phone).includes(digits));
    });
  }, [bookings, f, today]);
  const inView = (view: View) => (booking: BookingRecord) => {
    if (view === "coming") return !isGone(booking) && bookingState(booking, today).text !== "Not paid in time" && (booking.travelDate ?? "").slice(0, 10) >= today && booking.status !== "Completed";
    if (view === "unpaid") return needsPayment(booking, today);
    if (view === "company") return needsCompany(booking);
    return true;
  };
  const list = narrowed.filter(inView(f.view));
  // People travelling soonest come first when we look ahead; otherwise the newest booking.
  if (f.view !== "all") list.sort((a, b) => (a.travelDate ?? "").localeCompare(b.travelDate ?? ""));
  const totals = totalsFor(list);
  const groups = f.group === "none" ? [] : groupBookings(list, f.group, context);
  if (f.view !== "all" && f.group !== "operator") groups.reverse();

  const places = useMemo(() => {
    const from = new Set<string>();
    const to = new Set<string>();
    for (const booking of bookings) { const road = bookingRoute(booking); if (road.from) from.add(road.from); if (road.to) to.add(road.to); }
    return { from: [...from].sort(), to: [...to].sort() };
  }, [bookings]);
  const companies = [...new Set([...Object.keys(context.operatorNames), ...bookings.map((booking) => booking.operatorId ?? "none")])].map((id) => ({ id, name: `${operatorName(id === "none" ? undefined : id, context)}${data?.tests.has(id) ? " (test)" : ""}` })).sort((a, b) => a.name.localeCompare(b.name));
  type Chip = { text: string; clear: Partial<Filters> };
  const maybe: (Chip | false)[] = [
    f.operator !== "all" && { text: companies.find((one) => one.id === f.operator)?.name ?? "Company", clear: { operator: "all" } },
    f.dates !== "all" && { text: f.dates === "custom" ? [f.start && `from ${shortDay(f.start)}`, f.end && `to ${shortDay(f.end)}`].filter(Boolean).join(" ") || "Pick dates" : DATE_PRESETS.find((one) => one.value === f.dates)!.label, clear: { dates: "all" as const, start: "", end: "" } },
    f.from !== "all" && { text: `From ${shortPlace(f.from)}`, clear: { from: "all" } },
    f.to !== "all" && { text: `To ${shortPlace(f.to)}`, clear: { to: "all" } },
    f.journey !== "all" && { text: STATUSES.find(([value]) => value === f.journey)?.[1] ?? f.journey, clear: { journey: "all" } },
    f.payment !== "all" && { text: PAYMENTS.find(([value]) => value === f.payment)?.[1] ?? f.payment, clear: { payment: "all" } },
    f.campus !== "all" && { text: universities.find((one) => one.id === f.campus)?.name ?? "University", clear: { campus: "all" } },
    f.group !== "none" && { text: `By ${GROUP_BY_OPTIONS.find((one) => one.value === f.group)!.label.toLowerCase()}`, clear: { group: "none" as const } },
  ];
  const set = maybe.filter((one): one is Chip => Boolean(one));

  const download = () => {
    const url = URL.createObjectURL(new Blob([`\uFEFF${bookingsToCsv(list, context)}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `bookings${f.operator !== "all" ? `-${operatorName(f.operator === "none" ? undefined : f.operator, context).replace(/[^A-Za-z0-9]+/g, "-")}` : ""}-${today}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const unpaid = narrowed.filter(inView("unpaid")).length;
  const coming = narrowed.filter(inView("coming")).length;
  const waiting = narrowed.filter(inView("company")).length;
  const views: { value: View; label: string }[] = [{ value: "all", label: "Newest" }, { value: "coming", label: coming ? `Coming (${coming})` : "Coming" }, { value: "unpaid", label: unpaid ? `Not paid (${unpaid})` : "Not paid" }, ...(waiting || f.view === "company" ? [{ value: "company" as const, label: `No company (${waiting})` }] : [])];
  const pick = (label: string, key: keyof Filters, options: [string, string][]) => <label key={key}><span className={fieldLabel}>{label}</span><select value={f[key]} onChange={(event) => change({ [key]: event.target.value })} className={fieldInput}>{options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>;
  const card = "overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]";

  return (
    <>
      <PageTop title="Bookings" note={data ? `${count(totals.bookings, "booking")}, ${count(totals.seats, "seat")}, ${formatMwk(totals.collected)} paid` : "Every booking, from every company"} action={<button type="button" onClick={download} disabled={!list.length} className={`${smallPlain} max-sm:hidden`}><Download size={18} aria-hidden="true" /> Download</button>} />
      <div className="grid gap-4">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
          <div className="flex gap-2.5">
            <div className="relative min-w-0 flex-1">
              <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-text" />
              <input type="search" aria-label="Find in this list" value={f.q} onChange={(event) => change({ q: event.target.value })} placeholder="Name or phone" className={`${fieldInput} !pl-11 [&::-webkit-search-cancel-button]:hidden ${f.q ? "!pr-11" : ""}`} />
              {f.q && <button type="button" aria-label="Clear" onClick={() => change({ q: "" })} className="absolute right-1 top-1/2 grid h-11 w-10 -translate-y-1/2 place-items-center text-navy"><X size={19} aria-hidden="true" /></button>}
            </div>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${smallPlain} min-h-[50px] flex-none ${open || set.length ? "!border-navy" : ""}`}><SlidersHorizontal size={18} aria-hidden="true" /> Filter{set.length > 0 && <span className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-navy px-1 text-[13px] text-white">{set.length}</span>}</button>
          </div>
          <Choice label="Which bookings" value={f.view} onChange={(view) => change({ view })} options={views} />
        </div>

        {open && (
          <Panel>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {pick("Company", "operator", [["all", "All companies"], ...companies.map((one) => [one.id, one.name] as [string, string])])}
              {pick("Travel day", "dates", DATE_PRESETS.map((one) => [one.value, one.label]))}
              {f.dates === "custom" && <><label><span className={fieldLabel}>First day</span><input type="date" value={f.start} onChange={(event) => change({ start: event.target.value })} className={fieldInput} /></label><label><span className={fieldLabel}>Last day</span><input type="date" value={f.end} onChange={(event) => change({ end: event.target.value })} className={fieldInput} /></label></>}
              {pick("From", "from", [["all", "Anywhere"], ...places.from.map((place) => [place, place] as [string, string])])}
              {pick("To", "to", [["all", "Anywhere"], ...places.to.map((place) => [place, place] as [string, string])])}
              {pick("Where the traveller is", "journey", [["all", "All"], ...STATUSES])}
              {pick("Payment", "payment", [["all", "All"], ...PAYMENTS])}
              {universities.length > 0 && pick("University", "campus", [["all", "All trips"], ...universities.map((one) => [one.id, one.name] as [string, string])])}
              {pick("Put together by", "group", [["none", "Nothing"], ["trip", "Trip"], ["operator", "Company"], ["date", "Travel day"]])}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-5"><button type="button" onClick={() => setOpen(false)} className={smallPlain}>Done</button><button type="button" onClick={download} disabled={!list.length} className={`${textLink} sm:hidden`}>Download the list</button></div>
          </Panel>
        )}
        {set.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Filters in use">
            {set.map((one) => <li key={one.text}><button type="button" onClick={() => change(one.clear)} aria-label={`Remove: ${one.text}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#e4ecf7] py-1 pl-4 pr-3 text-[15px] font-semibold text-navy transition hover:bg-[#d5e1f2]">{one.text}<X size={16} aria-hidden="true" /></button></li>)}
            {set.length > 1 && <li><button type="button" onClick={() => { setFilters({ ...EMPTY, q: f.q, view: f.view }); setShown(PAGE); }} className={textLink}>Clear all</button></li>}
          </ul>
        )}

        {error && <Say tone="bad">{error}</Say>}
        {!data && !error && <Panel><Waiting>Loading the bookings</Waiting></Panel>}
        {data && list.length === 0 && (
          <Panel title={f.q || set.length ? "Nothing fits" : f.view === "unpaid" ? "Everyone who travels soon has paid" : f.view === "coming" ? "Nobody is travelling soon" : "No bookings yet"} note={f.q || set.length ? "Try other words, or take a filter away." : f.view === "all" ? "They show here as soon as someone books." : "New bookings show here by themselves."}>
            {f.view !== "all" && <button type="button" onClick={() => change({ view: "all" })} className={textLink}>See the newest bookings</button>}
          </Panel>
        )}
        {list.length > 0 && f.group === "none" && <ul className={card}>{list.slice(0, shown).map((booking) => <BookingRow key={booking.bookingId} booking={booking} context={context} today={today} />)}</ul>}
        {groups.slice(0, shown).map((group) => {
          const isOpen = opened.includes(group.key);
          return (
            <section key={group.key} className={card}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpened(isOpen ? opened.filter((key) => key !== group.key) : [...opened, group.key])} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-[#f4f8fd] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange sm:px-6">
                <span className="min-w-0 flex-1"><span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{group.title.replace(" → ", " to ")}</span><span className="block text-sm leading-snug text-slate-text">{[group.subtitle.split(" · ").join(", "), count(group.totals.seats, "seat"), `${formatMwk(group.totals.collected)} paid`, group.totals.cancelled > 0 && `${group.totals.cancelled} cancelled or not paid`].filter(Boolean).join(", ")}</span></span>
                <ChevronDown size={20} aria-hidden="true" className={`flex-none text-[#8da2c2] transition ${isOpen ? "rotate-180" : ""}`} />
              </button>
              {isOpen && <ul className="border-t border-[#e6ebf3]">{group.bookings.map((booking) => <BookingRow key={booking.bookingId} booking={booking} context={context} today={today} />)}</ul>}
            </section>
          );
        })}
        {(f.group === "none" ? list.length : groups.length) > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className={`${smallPlain} justify-self-center`}>Show more</button>}
      </div>
    </>
  );
}
