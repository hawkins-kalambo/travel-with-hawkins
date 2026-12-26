import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import JourneyBand from "@/app/components/booking/JourneyBand";
import HowItWorks from "./HowItWorks";

/** The page around signing in and following an application. */
export default function AmbassadorAuthShell({ title, subtitle, children, step, steps }: { title: string; subtitle: string; children: ReactNode; step?: number; steps?: readonly string[] }) {
  return (
    <div className="min-h-screen bg-off-white text-navy-midnight">
      <header className="border-b border-border-light bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-8 lg:h-[72px]">
          <Link href="/" className="flex min-h-11 items-center gap-2.5">
            <Image src="/logo.png" width={40} height={40} className="h-9 w-9 object-contain" alt="" />
            <span className="leading-tight"><span className="block text-base font-extrabold text-navy">Ambassadors</span><span className="block text-[13px] text-slate-text">Travel with Hawkins</span></span>
          </Link>
        </div>
      </header>
      <JourneyBand title={title} subtitle={subtitle} {...(step && steps ? { step, steps, stepsLabel: "Your application" } : {})} />
      <main className="mx-auto grid max-w-6xl items-start gap-4 px-4 pb-16 pt-4 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:gap-6 lg:pt-8">
        <div className="min-w-0">{children}</div>
        <HowItWorks />
      </main>
    </div>
  );
}
