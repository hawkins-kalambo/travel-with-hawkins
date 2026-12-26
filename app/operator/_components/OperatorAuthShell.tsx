import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Banknote, CalendarDays, ScanLine, Users } from "lucide-react";
import JourneyBand from "@/app/components/booking/JourneyBand";
import { panel, panelTitle } from "@/app/components/booking/styles";

const INSIDE = [
  { icon: CalendarDays, title: "Sell your seats", note: "Set your routes, prices and days. Travellers book online and on WhatsApp." },
  { icon: Users, title: "Know who is coming", note: "Every passenger, their seat and where they get on." },
  { icon: ScanLine, title: "Check tickets at the bus", note: "Scan with your phone. It works without signal." },
  { icon: Banknote, title: "See your money", note: "What you earned each week, and every payment to you." },
];

/** The page around signing in and applying, in the look of the portal itself. */
export default function OperatorAuthShell({ title, subtitle, children, step, steps }: { title: string; subtitle: string; children: ReactNode; step?: number; steps?: readonly string[] }) {
  return (
    <div className="min-h-screen bg-off-white text-navy-midnight">
      <header className="border-b border-border-light bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-8 lg:h-[72px]">
          <Link href="/" className="flex min-h-11 items-center gap-2.5">
            <Image src="/logo.png" width={40} height={40} className="h-9 w-9 object-contain" alt="" />
            <span className="leading-tight"><span className="block text-base font-extrabold text-navy">For operators</span><span className="block text-[13px] text-slate-text">Travel with Hawkins</span></span>
          </Link>
        </div>
      </header>
      <JourneyBand title={title} subtitle={subtitle} {...(step && steps ? { step, steps, stepsLabel: "Applying" } : {})} />
      <main className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 pt-4 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:gap-6 lg:pt-8">
        <div className="min-w-0">{children}</div>
        <section className={`${panel} h-fit`}>
          <h2 className={panelTitle}>What you can do here</h2>
          <ul className="mt-4 grid gap-4">
            {INSIDE.map(({ icon: Icon, title: name, note }) => (
              <li key={name} className="flex gap-3.5">
                <Icon size={23} aria-hidden="true" className="mt-0.5 flex-none text-orange-text" />
                <span><span className="block text-base font-bold leading-snug">{name}</span><span className="block text-[15px] leading-relaxed text-slate-text">{note}</span></span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
