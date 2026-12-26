import type { Metadata } from "next";
import Link from "next/link";
import { whatsappUrl } from "../components/WhatsAppButton";
import { whatsAppBotNumberDisplay } from "@/lib/whatsappLink";
import {
  DATE_CHANGE_RULE,
  FEE_RULE,
  FREE_CANCEL_HOURS,
  NEVER_ASK_RULE,
  OPERATOR_CHECK,
  REFUND_WORKING_DAYS,
} from "@/lib/bookingPolicy";

export const metadata: Metadata = {
  title: "Refunds and safe booking",
  description: "When you get your bus fare and booking fee back, how fast we pay refunds, and how to know a message is really from Travel with Hawkins.",
  alternates: { canonical: "/refunds" },
};

const CASES: { when: string; fare: string; fee: string; good: boolean }[] = [
  { when: "The bus company cancels the trip", fare: "Full refund", fee: "Full refund", good: true },
  { when: `You cancel ${FREE_CANCEL_HOURS} hours or more before departure`, fare: "Full refund", fee: "Not refundable", good: true },
  { when: `You cancel less than ${FREE_CANCEL_HOURS} hours before, or miss the bus`, fare: "Not refundable", fee: "Not refundable", good: false },
];

const cell = "flex items-baseline justify-between gap-3 border-t border-border-light py-2 text-[15px]";

export default function RefundsPage() {
  return (
    <main className="min-h-screen bg-off-white px-5 pb-14 pt-8 text-navy-midnight sm:px-6 sm:pt-12">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-[27px] font-extrabold leading-tight tracking-[-0.02em] text-navy sm:text-4xl">Refunds and safe booking</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-[#33435c] sm:text-lg">These rules are for bus tickets. We pay refunds within {REFUND_WORKING_DAYS} working days.</p>

        <section aria-labelledby="refund-cases" className="mt-7">
          <h2 id="refund-cases" className="text-lg font-extrabold text-navy sm:text-xl">When do I get my money back?</h2>
          <ul className="mt-3 grid gap-3">
            {CASES.map((item) => (
              <li key={item.when} className={`rounded-2xl border-[1.5px] bg-white p-4 ${item.good ? "border-[#b9d8c6]" : "border-border-light"}`}>
                <h3 className="pb-2 text-[15px] font-bold leading-snug sm:text-base">{item.when}</h3>
                <p className={cell}>
                  <span className="text-slate-text">Bus fare you paid</span>
                  <strong className={item.fare === "Full refund" ? "text-green-700" : ""}>{item.fare}</strong>
                </p>
                <p className={cell}>
                  <span className="text-slate-text">Booking fee</span>
                  <strong className={item.fee === "Full refund" ? "text-green-700" : ""}>{item.fee}</strong>
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[15px] leading-relaxed text-[#33435c]">{DATE_CHANGE_RULE}</p>
        </section>

        <section aria-labelledby="refund-how" className="mt-8">
          <h2 id="refund-how" className="text-lg font-extrabold text-navy sm:text-xl">How do I ask?</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#33435c]">
            Send us your booking ID on WhatsApp, or call. Tell us if you want your money back or a new date.
          </p>
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-12 items-center rounded-xl bg-[#168c4b] px-5 text-[15px] font-bold text-white transition hover:bg-[#11723d] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200">
            Message us on WhatsApp
          </a>
        </section>

        <section aria-labelledby="really-us" className="mt-9 rounded-2xl bg-navy p-5 text-white sm:p-7">
          <h2 id="really-us" className="text-lg font-extrabold sm:text-xl">How to know it&apos;s really us</h2>
          <dl className="mt-3 grid gap-3 text-[15px] sm:grid-cols-3">
            <div>
              <dt className="text-[13px] text-[#c4d3ea]">Website</dt>
              <dd className="font-bold">travelwithhawkins.com</dd>
            </div>
            <div>
              <dt className="text-[13px] text-[#c4d3ea]">WhatsApp</dt>
              <dd className="font-bold">{whatsAppBotNumberDisplay()}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-[#c4d3ea]">Phone</dt>
              <dd className="font-bold">
                <a href="tel:+265886470843" className="underline-offset-2 hover:underline">0886 470 843</a>
                <br />
                <a href="tel:+265989127308" className="underline-offset-2 hover:underline">0989 127 308</a>
              </dd>
            </div>
          </dl>
          <ul className="mt-4 grid list-disc gap-1.5 pl-5 text-[15px] leading-relaxed">
            <li>{NEVER_ASK_RULE}</li>
            <li>Pay only on the PayChangu page that opens from your booking. Don&apos;t send money to a personal number.</li>
            <li>Every booking has an ID. Check it any time under <Link href="/payment" className="font-bold underline underline-offset-2">Find my booking</Link>.</li>
          </ul>
        </section>

        <section aria-labelledby="companies" className="mt-8">
          <h2 id="companies" className="text-lg font-extrabold text-navy sm:text-xl">Who runs the buses?</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#33435c]">
            Bus companies run the trips, and we sell their seats. {OPERATOR_CHECK} You see the company&apos;s name before you pay.
          </p>
          <p className="mt-2 text-[15px] leading-relaxed text-[#33435c]">{FEE_RULE}</p>
        </section>
      </div>
    </main>
  );
}
