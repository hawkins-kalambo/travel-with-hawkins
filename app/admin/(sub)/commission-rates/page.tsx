"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { amountOf, lostReason, roadOf, shortPlace, stageOf, whatsAppLink, type Referral } from "@/lib/ambassadorEarnings";
import { everyWords, nextPayDay, PAY_EVERY, payWords, rateProblem, type PayPlan } from "@/lib/ambassadorPay";
import { fieldInput, fieldLabel } from "@/app/components/booking/styles";
import { Ask, Choice, count, longDay, Panel, Say, shortDay, smallNavy, smallPlain, Tag, textLink, today, Waiting } from "@/app/components/portal/look";
import { send } from "@/app/components/portal/send";

type Ambassador = { id: string; full_name: string | null; phone: string | null; whatsapp_number: string | null; referral_code: string | null; status: string | null };
type Row = Referral & { ambassador_id: string | null; ambassador: Ambassador | null };
type Route = { id: string; from: string; to: string; company: string | null; test: boolean; active: boolean; fare: number; type: "fixed" | "percentage"; amount: number };
type Data = { bookingFee: number; pay: PayPlan; routes: Route[]; referrals: Row[] };
/** Both directions of a road, when they pay the same. */
type Road = { key: string; ids: string[]; name: string; company: string; test: boolean; active: boolean; least: number; most: number; type: Route["type"]; amount: number };
type Show = "pay" | "check" | "rates";
type Asking = { kind: "pay"; who: Ambassador; rows: Row[] } | { kind: "amount"; row: Row } | { kind: "refuse"; row: Row } | { kind: "rate"; road: Road } | { kind: "payday" };

const URL = "/api/admin/ambassador-pay";
const sum = (rows: Row[]) => rows.reduce((total, row) => total + amountOf(row), 0);
const day = (value: string | null | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(String(value ?? "")) ? shortDay(String(value)) : "");
const rateWords = (rate: { type: string; amount: number }) => (rate.type === "percentage" ? `${rate.amount}% of the fare` : formatMwk(rate.amount));

function roadsOf(routes: Route[]): Road[] {
  const roads = new Map<string, Road>();
  for (const route of routes) {
    const ends = [shortPlace(route.from), shortPlace(route.to)];
    const key = [...ends].sort().concat(route.company ?? "", route.type, String(route.amount), String(route.active)).join("|");
    const road = roads.get(key);
    if (road) {
      road.ids.push(route.id);
      road.name = ends.join(" and ").split(" and ").sort((a, b) => Number(/^[A-Z]{2,}$/.test(a)) - Number(/^[A-Z]{2,}$/.test(b))).join(" and ");
      road.least = Math.min(road.least, route.fare);
      road.most = Math.max(road.most, route.fare);
    } else roads.set(key, { key, ids: [route.id], name: ends.join(" to "), company: route.company ?? "", test: route.test, active: route.active, least: route.fare, most: route.fare, type: route.type, amount: route.amount });
  }
  return [...roads.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function BookingLine({ row, children }: { row: Row; children?: React.ReactNode }) {
  const gone = row.booking_payment_status === null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{row.customer_name || "Traveller"}</p>
        <p className="text-[15px] leading-snug text-slate-text">{roadOf(row.route)}{day(row.travel_date) && <>, <span className="whitespace-nowrap">{day(row.travel_date)}</span></>}<span className="block">{row.booking_id}{gone && <span className="font-bold text-red-800">, booking removed</span>}</span></p>
      </div>
      <p className="text-base font-extrabold tabular-nums text-navy">{formatMwk(amountOf(row))}</p>
      {children && <div className="flex w-full flex-wrap gap-x-5 sm:w-auto">{children}</div>}
    </li>
  );
}
const plainAction = "min-h-11 text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4 disabled:opacity-60";

export default function AmbassadorPayPage() {
  const [data, setData] = useState<Data | null>(null);
  const [show, setShow] = useState<Show>("pay");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  // What is typed in the open question.
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<Route["type"]>("fixed");
  const [every, setEvery] = useState("14");
  const [first, setFirst] = useState("");
  const [how, setHow] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch(URL, { cache: "no-store" })).json();
      if (result.success) setData(result);
      else setError(result.error || "We could not load ambassador pay.");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (!data) return error ? <Say tone="bad">{error}</Say> : <Panel><Waiting>Loading ambassador pay</Waiting></Panel>;

  const now = today();
  const ready = data.referrals.filter((row) => row.commission_status === "approved" && row.ambassador);
  const people = [...new Map(ready.map((row) => [row.ambassador!.id, row.ambassador!])).values()]
    .map((who) => ({ who, rows: ready.filter((row) => row.ambassador_id === who.id) }))
    .sort((a, b) => sum(b.rows) - sum(a.rows));
  const checking = data.referrals.filter((row) => stageOf(row, now) === "checking");
  const waiting = data.referrals.filter((row) => stageOf(row, now) === "unpaid");
  const lost = data.referrals.filter((row) => stageOf(row, now) === "lost");
  const paid = data.referrals.filter((row) => row.commission_status === "paid");
  const roads = roadsOf(data.routes.filter((route) => !route.test));
  const next = nextPayDay(data.pay, now);

  const open = (question: Asking) => {
    setProblem("");
    setMessage("");
    setError("");
    if (question.kind === "amount") setAmount(String(amountOf(question.row)));
    if (question.kind === "rate") { setAmount(String(question.road.amount)); setType(question.road.type); }
    if (question.kind === "payday") { setEvery(String(data.pay.everyDays)); setFirst(next ?? ""); setHow(data.pay.how ?? ""); }
    setAsking(question);
  };
  const run = async (work: ReturnType<typeof send>, done: string, inQuestion = true) => {
    setBusy(true);
    setProblem("");
    setError("");
    setMessage("");
    const sent = await work;
    if (sent.ok) {
      setAsking(null);
      setMessage(done);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (inQuestion) setProblem(sent.error);
    else setError(sent.error);
    await load();
    setBusy(false);
  };
  const commission = (row: Row, change: Record<string, unknown>) => send("/api/commissions", "PATCH", { referralId: row.id, ...change });
  const answer = async () => {
    if (!asking) return;
    if (asking.kind === "pay") await run(send(URL, "PATCH", { action: "pay", ambassadorId: asking.who.id, referralIds: asking.rows.map((row) => row.id) }), `${asking.who.full_name} is marked as paid, ${formatMwk(sum(asking.rows))}. They see it in their portal.`);
    if (asking.kind === "amount") await run(commission(asking.row, { commissionAmount: Number(amount) }), `The commission for ${asking.row.customer_name} is now ${formatMwk(Number(amount))}.`);
    if (asking.kind === "refuse") await run(commission(asking.row, { commissionStatus: "cancelled" }), `No commission is paid for ${asking.row.customer_name}.`);
    if (asking.kind === "rate") await run(send(URL, "PATCH", { action: "rate", routeIds: asking.road.ids, type, amount: Number(amount) }), `${asking.road.name} now pays ${rateWords({ type, amount: Number(amount) })} for each new booking.`);
    if (asking.kind === "payday") await run(send(URL, "PATCH", { action: "payday", everyDays: Number(every), firstDay: first || null, how }), "The pay day is saved. Ambassadors see it in their portal.");
  };

  const rateWrong = asking?.kind === "rate" ? rateProblem({ type, amount: amount === "" ? "" : Number(amount) }, asking.road.least) : null;
  const pays = asking?.kind === "rate" && !rateWrong ? (type === "percentage" ? Math.round((asking.road.most * Number(amount)) / 100) : Number(amount)) : 0;
  const amountWrong = asking?.kind === "amount" && (amount === "" || !Number.isInteger(Number(amount)) || Number(amount) < 0);
  const ready2 = !(asking?.kind === "rate" && rateWrong) && !amountWrong;

  return (
    <div className="grid max-w-4xl gap-4 text-navy-midnight lg:gap-6">
      <div>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-[-0.02em] text-navy">Ambassador pay</h1>
        <p className="mt-1 text-base leading-snug text-slate-text">What each trip pays, bookings to check, and who to pay</p>
      </div>
      {error && <Say tone="bad">{error}</Say>}
      {message && <Say tone="good">{message}</Say>}
      <Choice label="Which part" value={show} onChange={(value) => { setShow(value); setMessage(""); }} options={[{ value: "pay", label: people.length ? `Pay (${people.length})` : "Pay" }, { value: "check", label: checking.length ? `Check (${checking.length})` : "Check" }, { value: "rates", label: "Commission" }]} />

      {show === "pay" && (
        <>
          <section className="flex flex-wrap items-end justify-between gap-4 rounded-[20px] bg-navy p-5 text-white sm:p-7">
            <div>
              <p className="text-[15px] font-semibold text-[#dbe4f2]">Next pay day</p>
              <p className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">{next ? (next === now ? "Today" : longDay(next)) : "Not chosen yet"}</p>
              <p className="mt-1 text-[15px] leading-snug text-[#dbe4f2]">{payWords(data.pay)} {people.length ? <><span className="whitespace-nowrap">{formatMwk(sum(ready))}</span> to pay now.</> : "Nobody to pay now."}</p>
            </div>
            <button type="button" onClick={() => open({ kind: "payday" })} className="min-h-11 rounded-xl border-[1.5px] border-white/50 px-4 text-[15px] font-bold transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange">{next ? "Change the pay day" : "Choose the pay day"}</button>
          </section>
          {people.length === 0 && <Panel title="Nobody to pay now" note="When you approve a commission in Check, the ambassador shows here." />}
          {people.map(({ who, rows }) => (
            <Panel key={who.id}>
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold leading-tight text-navy [overflow-wrap:anywhere]">{who.full_name}</h2>
                  <p className="mt-0.5 text-[15px] leading-snug text-slate-text">{[who.referral_code, count(rows.length, "booking")].filter(Boolean).join(", ")}</p>
                  {String(who.status).toLowerCase() !== "active" && <p className="mt-2"><Tag tone="wait">Code switched off</Tag></p>}
                </div>
                <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-navy">{formatMwk(sum(rows))}</p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
                {who.phone && <a href={`tel:${who.phone}`} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><Phone size={17} aria-hidden="true" /> {who.phone}</a>}
                {(who.whatsapp_number || who.phone) && <a href={whatsAppLink(`Hello ${who.full_name?.split(" ")[0] ?? ""}, this is Travel with Hawkins.`, who.whatsapp_number || who.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><MessageCircle size={17} aria-hidden="true" /> WhatsApp</a>}
              </div>
              <details className="mt-1 border-t border-[#e6ebf3]">
                <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] font-bold text-slate-text">See the {count(rows.length, "booking")}</summary>
                <ul className="divide-y divide-[#e6ebf3]">{rows.map((row) => <BookingLine key={row.id} row={row}><button type="button" onClick={() => open({ kind: "amount", row })} className={plainAction}>Change amount</button></BookingLine>)}</ul>
              </details>
              <button type="button" disabled={busy} onClick={() => open({ kind: "pay", who, rows })} className={`${smallNavy} mt-3 min-h-[50px] w-full sm:w-auto`}>I sent the money</button>
            </Panel>
          ))}
          {paid.length > 0 && (
            <Panel title="Paid before" note={`${formatMwk(sum(paid))} for ${count(paid.length, "booking")}`}>
              <ul className="mt-1 divide-y divide-[#e6ebf3]">{paid.slice(0, 10).map((row) => <li key={row.id} className="flex items-center justify-between gap-4 py-3 text-[15px] leading-snug"><span className="min-w-0"><span className="block text-base font-bold [overflow-wrap:anywhere]">{row.ambassador?.full_name ?? "Ambassador"}</span><span className="text-slate-text">{row.customer_name}{row.paid_at && <>, <span className="whitespace-nowrap">paid {day(row.paid_at)}</span></>}</span></span><span className="flex-none text-base font-extrabold tabular-nums text-navy">{formatMwk(amountOf(row))}</span></li>)}</ul>
            </Panel>
          )}
        </>
      )}

      {show === "check" && (
        <>
          <Panel title={checking.length ? count(checking.length, "booking to check", "bookings to check") : "Nothing to check now"} note={checking.length ? "The traveller has paid. Approve it, and the ambassador is paid on the next pay day." : "When a traveller pays for a seat booked with a code, it shows here."}>
            <ul className="mt-1 divide-y divide-[#e6ebf3]">
              {checking.map((row) => (
                <BookingLine key={row.id} row={row}>
                  <p className="w-full text-[15px] text-slate-text">Code of <span className="font-bold text-navy-midnight">{row.ambassador?.full_name ?? "a removed ambassador"}</span></p>
                  <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-1">
                    <button type="button" disabled={busy} onClick={() => void run(commission(row, { commissionStatus: "approved" }), `Approved. ${row.ambassador?.full_name ?? "The ambassador"} earned ${formatMwk(amountOf(row))}.`, false)} className={smallNavy}>Approve</button>
                    <button type="button" disabled={busy} onClick={() => open({ kind: "amount", row })} className={plainAction}>Change amount</button>
                    <button type="button" disabled={busy} onClick={() => open({ kind: "refuse", row })} className="min-h-11 text-[15px] font-bold text-red-700">Refuse</button>
                  </div>
                </BookingLine>
              ))}
            </ul>
          </Panel>
          {waiting.length > 0 && <Panel title={`${count(waiting.length, "traveller has", "travellers have")} not paid yet`} note="Nothing to do. They move up when they pay."><ul className="mt-1 divide-y divide-[#e6ebf3]">{waiting.map((row) => <BookingLine key={row.id} row={row} />)}</ul></Panel>}
          {lost.length > 0 && <details className="rounded-[20px] bg-white px-5 shadow-[0_4px_14px_rgba(11,25,49,0.07)] sm:px-7"><summary className="min-h-14 cursor-pointer py-4 text-[15px] font-bold text-slate-text">{count(lost.length, "booking")} that did not happen</summary><ul className="divide-y divide-[#e6ebf3] pb-4">{lost.map((row) => <li key={row.id} className="flex items-center justify-between gap-4 py-3"><span className="min-w-0"><span className="block text-base font-bold">{row.customer_name}</span><span className="text-[15px] text-slate-text">{roadOf(row.route)}, {row.ambassador?.full_name ?? "no ambassador"}</span></span><Tag tone="bad">{lostReason(row)}</Tag></li>)}</ul></details>}
        </>
      )}

      {show === "rates" && (
        <>
          <Panel title="What an ambassador earns" note="For each booking a traveller pays. A change counts for new bookings. Bookings already made keep their amount.">
            {roads.some((road) => road.active) ? (
              <ul className="mt-2 divide-y divide-[#e6ebf3]">
                {roads.filter((road) => road.active).map((road) => (
                  <li key={road.key} className="flex items-center justify-between gap-4 py-3.5">
                    <div className="min-w-0"><p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{road.name}</p><p className="text-[15px] leading-snug text-slate-text">{road.company && `${road.company}, `}<span className="whitespace-nowrap">fare {formatMwk(road.least)}{road.most !== road.least ? ` to ${road.most.toLocaleString("en-US")}` : ""}</span></p></div>
                    <div className="flex flex-none flex-col items-end sm:flex-row sm:items-center sm:gap-5"><p className={`text-base font-extrabold tabular-nums ${road.amount ? "text-[#0f6b38]" : "text-slate-text"}`}>{road.amount ? rateWords(road) : "Nothing"}</p><button type="button" onClick={() => open({ kind: "rate", road })} className={plainAction} aria-label={`Change what ${road.name} pays`}>Change</button></div>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-[15px] text-slate-text">No trips are on sale now.</p>}
          </Panel>
          {roads.some((road) => !road.active) && (
            <details className="rounded-[20px] bg-white px-5 shadow-[0_4px_14px_rgba(11,25,49,0.07)] sm:px-7">
              <summary className="min-h-14 cursor-pointer py-4 text-[15px] font-bold text-slate-text">Trips that are not on sale</summary>
              <ul className="divide-y divide-[#e6ebf3] pb-4">{roads.filter((road) => !road.active).map((road) => <li key={road.key} className="flex items-center justify-between gap-4 py-3"><p className="min-w-0 text-base font-bold leading-snug">{road.name}<span className="block text-[15px] font-normal text-slate-text">{road.amount ? rateWords(road) : "Nothing"}</span></p><button type="button" onClick={() => open({ kind: "rate", road })} className={smallPlain}>Change</button></li>)}</ul>
            </details>
          )}
        </>
      )}

      {asking && (
        <Ask
          title={asking.kind === "pay" ? `Did you send ${formatMwk(sum(asking.rows))} to ${asking.who.full_name}?` : asking.kind === "amount" ? `Commission for ${asking.row.customer_name}` : asking.kind === "refuse" ? `No commission for ${asking.row.customer_name}?` : asking.kind === "rate" ? asking.road.name : "When do you pay ambassadors?"}
          yes={asking.kind === "pay" ? "Yes, it is sent" : asking.kind === "refuse" ? "Refuse it" : "Save"}
          danger={asking.kind === "refuse"}
          ready={ready2}
          onYes={answer}
          onClose={() => setAsking(null)}
        >
          {asking.kind === "pay" && <><p>Send the money first{asking.who.phone ? <>, to <span className="font-bold text-navy-midnight">{asking.who.phone}</span></> : ""}. Then mark it here, and they get a message in their portal.</p><p className="font-bold text-navy-midnight">You can&apos;t undo this.</p></>}
          {asking.kind === "refuse" && <p>The ambassador gets nothing for this booking. The traveller&apos;s seat stays as it is.</p>}
          {asking.kind === "amount" && <label className="mt-1 block text-navy-midnight"><span className={fieldLabel}>Amount in MWK</span><input autoFocus type="number" inputMode="numeric" min={0} value={amount} onChange={(event) => setAmount(event.target.value)} className={fieldInput} /><span className="mt-1.5 block text-sm text-slate-text">Only this booking changes.</span></label>}
          {asking.kind === "rate" && (
            <div className="mt-1 grid gap-4 text-navy-midnight">
              <Choice label="How it is counted" value={type} onChange={setType} options={[{ value: "fixed", label: "An amount" }, { value: "percentage", label: "Part of the fare" }]} />
              <label><span className={fieldLabel}>{type === "fixed" ? "MWK for each booking" : "Percent of the fare"}</span><input autoFocus type="number" inputMode="numeric" min={0} value={amount} onChange={(event) => setAmount(event.target.value)} className={fieldInput} /></label>
              {rateWrong ? amount !== "" && <Say tone="bad">{rateWrong}</Say> : (
                <p className="text-[15px] leading-relaxed text-[#43566a]">{type === "percentage" ? `On a fare of ${formatMwk(asking.road.most)}, this pays ${formatMwk(pays)}. ` : ""}{pays > data.bookingFee && data.bookingFee > 0 ? <span className="font-bold text-orange-text">This is more than our booking fee for one seat, {formatMwk(data.bookingFee)}.</span> : `Our booking fee for one seat is ${formatMwk(data.bookingFee)}.`}</p>
              )}
            </div>
          )}
          {asking.kind === "payday" && (
            <div className="mt-1 grid gap-4 text-navy-midnight">
              <div><p className={fieldLabel}>How often</p><Choice label="How often" value={every} onChange={setEvery} options={PAY_EVERY.map((days) => ({ value: String(days), label: everyWords({ everyDays: days, firstDay: null, how: null }).replace("every ", "").replace(/^./, (letter) => letter.toUpperCase()) }))} /></div>
              <label><span className={fieldLabel}>Next pay day</span><input type="date" min={now} value={first} onChange={(event) => setFirst(event.target.value)} className={fieldInput} /></label>
              <label><span className={fieldLabel}>How you send the money</span><input maxLength={60} value={how} onChange={(event) => setHow(event.target.value)} placeholder="Airtel Money or Mpamba" className={fieldInput} /></label>
              <p className="text-[15px] leading-relaxed text-[#43566a]">Ambassadors see this in their portal, and people see it when they apply.</p>
            </div>
          )}
          {problem && <Say tone="bad">{problem}</Say>}
        </Ask>
      )}
      <p className="text-[15px] text-slate-text">Looking for one ambassador? <Link href="/admin/ambassadors" className={textLink}>Open Ambassadors</Link></p>
    </div>
  );
}
