import Link from "next/link";
import { IconArrowRight, IconRoute, IconUsers } from "../Icon";

// Students are one audience among many on the nationwide site (agreed Dec
// 2026): a single section for campus trips and the ambassador programme.
export default function StudentsSection() {
  return (
    <section id="students" className="px-4 py-12 sm:px-8 sm:py-16">
      <div className="mx-auto grid max-w-6xl gap-6 overflow-hidden rounded-[28px] bg-navy p-7 text-white sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-orange">For students</p>
          <h2 className="mt-2 text-2xl font-black sm:text-3xl">Campus trips, made easy</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-white/80 sm:text-base">
            Heading to campus or home for the holidays? Pick your university as your From or To place, choose your bus and book your seat. Add your
            student ID if you have one.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/trips"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-orange px-6 text-sm font-black text-white transition hover:bg-orange-hover"
            >
              Find a campus trip <IconArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/apply"
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/40 px-6 text-sm font-black text-white transition hover:bg-white/10"
            >
              Become a student ambassador
            </Link>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <div className="flex items-start gap-3 rounded-2xl bg-white/10 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange text-white">
              <IconRoute className="h-5 w-5" title="Campus routes" />
            </span>
            <p className="text-sm leading-6 text-white/85">Dedicated routes to and from Malawi&apos;s universities, with campus pickup points.</p>
          </div>
          <div className="flex items-start gap-3 rounded-2xl bg-white/10 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange text-white">
              <IconUsers className="h-5 w-5" title="Ambassadors" />
            </span>
            <p className="text-sm leading-6 text-white/85">Student ambassadors earn commission by helping classmates book their trips.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
