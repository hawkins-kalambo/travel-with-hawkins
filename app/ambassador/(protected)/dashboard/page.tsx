"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { formatMwk } from "@/lib/currency";
import { stageOf, whatsAppLink } from "@/lib/ambassadorEarnings";
import { nextPayDay, payWords } from "@/lib/ambassadorPay";
import { primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { count, longDay, Panel, textLink, today } from "@/app/components/portal/look";
import { useAmbassador } from "../../_components/AmbassadorProvider";
import CodeTag from "../../_components/CodeTag";
import CopyButton from "../../_components/CopyButton";
import HowItWorks from "../../_components/HowItWorks";
import PersonRow from "../../_components/PersonRow";
import { messageFor } from "../../_components/messages";

export default function AmbassadorHomePage() {
  const { me, code, link, origin, people, totals, pay } = useAmbassador();
  const alive = people.filter((row) => stageOf(row, today()) !== "lost");
  const payDay = nextPayDay(pay, today());
  const onTheWay = totals.checking.money + totals.unpaid.money;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-6">
      <div className="grid min-w-0 content-start gap-5">
        <CodeTag code={code} name={me.full_name ?? ""} university={me.university ?? ""} link={link} />
        <div className="mx-auto grid w-full max-w-[400px] gap-2.5">
          <a href={whatsAppLink(messageFor("any", link, code))} target="_blank" rel="noopener noreferrer" className={primaryButton}><MessageCircle size={20} aria-hidden="true" /> Send on WhatsApp</a>
          <div className="grid grid-cols-2 gap-2.5">
            <CopyButton text={link} label="Copy link" className={`${secondaryButton} !px-3`} />
            <Link href="/ambassador/share" className={`${secondaryButton} !px-3`}>Status picture</Link>
          </div>
        </div>
      </div>

      <div className="grid min-w-0 content-start gap-4 lg:gap-6">
        <section className="rounded-[20px] bg-navy p-5 text-white shadow-[0_4px_14px_rgba(11,25,49,0.16)] sm:p-7">
          <h2 className="text-[15px] font-semibold text-[#dbe4f2]">Earned, ready to be paid to you</h2>
          <p className="mt-1 text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums sm:text-[48px]">{formatMwk(totals.ready.money)}</p>
          <p className="mt-2 text-[15px] leading-snug text-[#dbe4f2]">{payDay ? <>Next pay day: <span className="font-bold text-white">{payDay === today() ? "today" : longDay(payDay)}</span></> : `We pay ${payWords(pay).replace(/^E/, "e")}`}</p>
          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-white/20 pt-4">
            <div><dt className="text-[15px] leading-snug text-[#dbe4f2]">On its way</dt><dd className="text-xl font-extrabold tabular-nums">{formatMwk(onTheWay)}</dd></div>
            <div><dt className="text-[15px] leading-snug text-[#dbe4f2]">Paid to you so far</dt><dd className="text-xl font-extrabold tabular-nums">{formatMwk(totals.paid.money)}</dd></div>
          </dl>
          <Link href="/ambassador/commissions" className="mt-3 inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-orange decoration-2 underline-offset-4">See your money</Link>
        </section>

        {people.length === 0 ? (
          <HowItWorks pay={pay} />
        ) : (
          <Panel title={alive.length ? `${count(alive.length, "person", "people")} booked with your code` : "Nobody is travelling with your code now"}>
            <ul className="divide-y divide-[#e6ebf3]">
              {(alive.length ? alive : people).slice(0, 4).map((row) => <PersonRow key={row.id} row={row} me={me.full_name ?? ""} origin={origin} />)}
            </ul>
            <Link href="/ambassador/customers" className={`${textLink} mt-3`}>See everyone</Link>
          </Panel>
        )}
      </div>
    </div>
  );
}
