import Link from "next/link";
import { IconChevronDown, IconChevronRight } from "../Icon";
import type { HelpAnswer } from "@/lib/helpAnswers";

/** Questions that open to show their answer. */
export default function HelpAnswers({ answers, open }: { answers: Omit<HelpAnswer, "topic">[]; /** The answer that starts open. */ open?: string }) {
  return (
    <div className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
      {answers.map((answer) => (
        <details key={answer.id} id={answer.id} open={answer.id === open} className="group scroll-mt-24 border-b border-[#e6ebf3] last:border-b-0">
          <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 text-[17px] font-bold leading-snug text-navy-midnight transition hover:bg-[#f7f9fd] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-orange/40 sm:px-7 [&::-webkit-details-marker]:hidden">
            {answer.q}
            <IconChevronDown className="h-5 w-5 flex-none text-orange-text transition group-open:rotate-180" />
          </summary>
          <div className="grid gap-2 px-5 pb-5 text-base leading-relaxed text-[#33435c] sm:px-7">
            {answer.a.map((line) => <p key={line} className="max-w-[62ch]">{line}</p>)}
            {answer.link && <p><Link href={answer.link.href} className="inline-flex min-h-11 items-center gap-1 font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">{answer.link.label}<IconChevronRight className="h-4 w-4" /></Link></p>}
          </div>
        </details>
      ))}
    </div>
  );
}
