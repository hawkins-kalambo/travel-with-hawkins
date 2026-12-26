import Link from "next/link";
import { formatMwk } from "@/lib/currency";
import { DATE_CHANGE_RULE, FARE_REFUND_RULE, FEE_REFUND_RULE, REFUND_TIME_RULE } from "@/lib/bookingPolicy";
import { IconChevronDown } from "../Icon";

const faqItems = (fee: string) => [
  { q: "Do I pay the full price now?", a: `No. You pay ${fee} now for each seat, to hold it. The bus fare is separate: pay it online, or in cash when you board.` },
  { q: "Can I get my money back?", a: `${FARE_REFUND_RULE} ${FEE_REFUND_RULE} ${REFUND_TIME_RULE}` },
  { q: "Which payments do you accept?", a: "Airtel Money, TNM Mpamba and bank card." },
  { q: "Where is my ticket?", a: "In your SMS, and under My bookings with your booking ID and phone number." },
  { q: "What if my plans change?", a: `Contact us with your booking ID. ${DATE_CHANGE_RULE}` },
];

export default function FAQSection({ bookingFee }: { bookingFee: number | null }) {
  const items = faqItems(bookingFee ? `the ${formatMwk(bookingFee)} booking fee` : "the booking fee");
  return (
    <section id="help-center" aria-labelledby="questions-heading" className="mx-auto grid max-w-[1168px] scroll-mt-24 gap-x-[72px] px-5 pb-9 pt-9 sm:px-6 md:grid-cols-[1fr_2fr] md:grid-rows-[auto_1fr] lg:pb-[92px] lg:pt-[84px]">
      <h2 id="questions-heading" className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-navy lg:text-[34px]">Questions</h2>
      <div className="mt-1.5 md:row-span-2 md:mt-0">
        {items.map((item, index) => (
          <details key={item.q} open={index === 0} className="group border-b border-border-light">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-1.5 text-[15px] font-bold leading-snug text-navy-midnight focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/50 lg:min-h-[62px] lg:text-lg [&::-webkit-details-marker]:hidden">
              {item.q}
              <IconChevronDown className="h-5 w-5 shrink-0 text-orange-text transition group-open:rotate-180" />
            </summary>
            <p className="pb-3.5 text-sm leading-relaxed text-[#33435c] lg:text-base">{item.a}</p>
          </details>
        ))}
      </div>
      <p className="mt-3.5 text-sm text-slate-text lg:text-base md:mt-2">
        Still need help?{" "}
        <Link href="/help" className="font-bold text-orange-text underline underline-offset-2">
          Open the Help Centre
        </Link>
      </p>
    </section>
  );
}
