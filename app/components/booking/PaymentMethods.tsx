import { NEVER_ASK_RULE } from "@/lib/bookingPolicy";
import { IconShield } from "../Icon";

/** How people can pay, and the one safety rule, right under every pay button. */
export default function PaymentMethods() {
  return (
    <div className="mt-4">
      <ul className="flex flex-wrap justify-center gap-1.5" aria-label="Ways to pay">
        {["Airtel Money", "TNM Mpamba", "Bank card"].map((method) => (
          <li key={method} className="rounded-lg border border-[#c9d3e2] px-2.5 py-1 text-[13px] font-semibold text-navy">{method}</li>
        ))}
      </ul>
      <p className="mt-3 flex gap-2 text-sm leading-snug text-slate-text">
        <IconShield className="mt-0.5 h-4 w-4 flex-none text-navy" />
        <span>{NEVER_ASK_RULE}</span>
      </p>
    </div>
  );
}
