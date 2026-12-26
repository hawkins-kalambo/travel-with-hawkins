"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { formatMwk } from "@/lib/currency";
import { shortPlace, type EarningTrip } from "@/lib/ambassadorEarnings";
import { payWords, type PayPlan } from "@/lib/ambassadorPay";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import HelpAnswers from "@/app/components/help/HelpAnswers";
import { Panel, textLink } from "@/app/components/portal/look";
import { ServiceHero, ServiceSection } from "@/app/components/services/ServicePage";
import CodeTag from "../_components/CodeTag";
import HowItWorks from "../_components/HowItWorks";
import ApplyForm from "./ApplyForm";

// The form has its own address, /apply#form, so the phone's back button
// goes back to this page and not away from it.
const FORM = "#form";
const watch = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};

const NEED = ["You study at a university in Malawi", "Your student number", "A Malawi phone number and an email", "A clear photo of you", "About five minutes"];
const GET = [
  ["Your own tag and link", "Friends scan it or tap it, and book."],
  ["Pictures and messages", "Ready for your WhatsApp status and groups."],
  ["Your own page", "See who booked, who paid, and what you earned."],
] as const;

const tripName = (trip: EarningTrip) => `${shortPlace(trip.from)} ${trip.bothWays ? "and" : "to"} ${shortPlace(trip.to)}`;

function Earnings({ trips, pay }: { trips: EarningTrip[]; pay: PayPlan }) {
  const [chosen, setChosen] = useState(0);
  const [people, setPeople] = useState(5);
  const trip = trips[chosen] ?? trips[0];
  const step = "grid h-[50px] w-[50px] flex-none place-items-center rounded-xl border-[1.5px] border-navy bg-white text-navy transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 disabled:opacity-40";
  return (
    <section className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
      <div className="grid gap-4 p-5 sm:p-7">
        <h2 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy">How much can you earn?</h2>
        <label><span className={fieldLabel}>Your friends travel between</span>
          <select value={chosen} onChange={(event) => setChosen(Number(event.target.value))} className={fieldInput}>{trips.map((one, index) => <option key={`${one.from}-${one.to}-${one.amount}`} value={index}>{tripName(one)}</option>)}</select>
        </label>
        <div>
          <p className={fieldLabel} id="how-many">Bookings that are paid</p>
          <div role="group" aria-labelledby="how-many" className="flex items-center gap-3">
            <button type="button" aria-label="One less" disabled={people <= 1} onClick={() => setPeople(people - 1)} className={step}><Minus size={20} aria-hidden="true" /></button>
            <p aria-live="polite" className="min-w-14 text-center text-[28px] font-extrabold leading-none tabular-nums text-navy">{people}</p>
            <button type="button" aria-label="One more" disabled={people >= 50} onClick={() => setPeople(people + 1)} className={step}><Plus size={20} aria-hidden="true" /></button>
          </div>
        </div>
      </div>
      <div className="bg-navy px-5 py-5 text-white sm:px-7">
        <p className="text-[15px] font-semibold text-[#dbe4f2]">You earn</p>
        <p aria-live="polite" className="mt-1 text-[36px] font-extrabold leading-none tracking-[-0.03em] tabular-nums sm:text-[42px]">{formatMwk(trip.amount * people)}</p>
        <p className="mt-2 text-[15px] leading-snug text-[#dbe4f2]">{formatMwk(trip.amount)} for each booking. We pay {payWords(pay).replace(/^E/, "e")}</p>
      </div>
    </section>
  );
}

export default function ApplyPage({ trips, pay }: { trips: EarningTrip[]; pay: PayPlan }) {
  const applying = useSyncExternalStore(watch, () => window.location.hash === FORM, () => false);
  const [opened, setOpened] = useState(false);
  if (applying && !opened) setOpened(true);
  const before = useRef(false);
  useEffect(() => {
    if (before.current !== applying) window.scrollTo(0, 0);
    before.current = applying;
  }, [applying]);

  const questions = [
    { id: "when-paid", q: "When do I get my money?", a: [`We pay ${payWords(pay).replace(/^E/, "e")}`, "A booking counts when the traveller has paid and we have checked it."] },
    { id: "cancelled", q: "What if a traveller does not pay or cancels?", a: ["Then you earn nothing for that booking. Your other bookings stay."] },
    { id: "cost", q: "Does it cost anything?", a: ["No. You never pay us to be an ambassador."] },
    { id: "how-long", q: "When do I hear from you?", a: ["Within 3 to 5 working days, by email. If the answer is yes, you get your code and a login."] },
  ];
  const apply = <a href={FORM} className={`${primaryButton} w-full sm:w-auto sm:min-w-60`}>Apply now</a>;

  return (
    <>
      {/* Kept while hidden, so going back does not lose what was written. */}
      {opened && <div hidden={!applying}><ApplyForm /></div>}
      <div hidden={applying} className="bg-off-white text-navy-midnight">
        <ServiceHero title="Be our ambassador" subtitle="Earn when your friends travel" picture="/scene/campus.svg" />
        <main className="mx-auto grid max-w-6xl gap-8 px-4 pb-16 pt-5 sm:px-8 lg:gap-14 lg:pt-8">
          <div className="grid items-start gap-5 lg:grid-cols-2 lg:gap-8">
            <div className="grid gap-5">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">{apply}<p className="text-[15px] text-slate-text">An ambassador already? <Link href="/ambassador/login" className={textLink}>Sign in</Link></p></div>
              {trips.length > 0 && <Earnings trips={trips} pay={pay} />}
            </div>
            <div className="grid gap-5 lg:gap-8">
              <HowItWorks title="How it works" pay={pay} />
              <Panel title="What you need"><ul className="mt-4 grid gap-3">{NEED.map((item) => <li key={item} className="flex gap-3 text-base font-semibold leading-snug"><Check size={20} strokeWidth={3} aria-hidden="true" className="mt-0.5 flex-none text-orange-text" />{item}</li>)}</ul></Panel>
            </div>
          </div>
          <ServiceSection title="What you get">
            <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-12">
              <CodeTag code="YOUR CODE" name="Your name" university="Your university" link="https://www.travelwithhawkins.com/book" />
              <ul className="grid gap-4">
                {GET.map(([name, note]) => <li key={name} className="flex gap-3.5"><Check size={24} strokeWidth={3} aria-hidden="true" className="mt-0.5 flex-none text-[#0f6b38]" /><p className="text-lg font-extrabold leading-snug">{name}<span className="block text-base font-normal leading-relaxed text-[#43566a]">{note}</span></p></li>)}
              </ul>
            </div>
          </ServiceSection>
          <ServiceSection title="Questions">
            <HelpAnswers answers={questions} />
            <a href={buildWhatsAppLink("Hello, I have a question about being an ambassador.")} target="_blank" rel="noopener noreferrer" className={`${textLink} mt-2`}>Ask us on WhatsApp</a>
          </ServiceSection>
          <div className="lg:text-center">{apply}</div>
        </main>
      </div>
    </>
  );
}
