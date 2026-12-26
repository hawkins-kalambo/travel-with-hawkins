import { payWords, type PayPlan } from "@/lib/ambassadorPay";
import { Panel } from "@/app/components/portal/look";

const STEPS = [
  ["You share your code", "Send your link, or let a friend scan your tag."],
  ["They book a seat", "Your code is kept on their phone for 30 days."],
  ["They pay for the seat", "We check the booking, and your money is earned."],
  ["We pay you", "You see it on the Money page."],
] as const;

export default function HowItWorks({ title = "How you earn", pay }: { title?: string; pay?: PayPlan }) {
  return (
    <Panel title={title}>
      <ol className="mt-4 grid">
        {STEPS.map(([name, note], index) => (
          <li key={name} className="relative flex gap-4 pb-5 last:pb-0">
            {index < STEPS.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[8px] top-5 w-0.5 bg-[repeating-linear-gradient(#f56600_0_6px,transparent_6px_11px)]" />}
            <span aria-hidden="true" className={`relative mt-1 h-[18px] w-[18px] flex-none rounded-full border-[4px] ${index === STEPS.length - 1 ? "border-orange bg-orange" : "border-navy bg-white"}`} />
            <span><span className="block text-base font-bold leading-snug">{name}</span><span className="block text-[15px] leading-relaxed text-slate-text">{index === STEPS.length - 1 && pay ? payWords(pay) : note}</span></span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
