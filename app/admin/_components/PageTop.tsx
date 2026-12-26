import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** The name of a page, one line about it, and its main button. */
export default function PageTop({ title, note, action, back }: { title: ReactNode; note?: ReactNode; action?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-5 print:hidden lg:mb-7">
      {back && <Link href={back.href} className="-ml-1.5 mb-1 inline-flex min-h-11 items-center gap-1 rounded-lg pr-2 text-[15px] font-bold text-navy hover:underline"><ChevronLeft size={20} aria-hidden="true" />{back.label}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em] text-navy [overflow-wrap:anywhere] lg:text-[36px]">{title}</h1>
          {note && <div className="mt-1.5 text-base leading-snug text-slate-text">{note}</div>}
        </div>
        {action}
      </div>
    </div>
  );
}
