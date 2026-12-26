import type { Metadata } from "next";
import Link from "next/link";
import JourneyBand from "../components/booking/JourneyBand";
import { panel } from "../components/booking/styles";
import { IconChevronRight } from "../components/Icon";
import TalkToUs from "../components/help/TalkToUs";
import ContactForm from "./ContactForm";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch with Travel with Hawkins for bus bookings and support across Malawi.",
  alternates: {
    canonical: "/contact",
  },
};

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight lg:pb-24">
      <JourneyBand title="Contact us" subtitle="Message, call or write to us" />
      <div className="mx-auto grid max-w-6xl items-start gap-5 px-4 pt-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-10 lg:pt-10">
        <div className="grid gap-4">
          <TalkToUs />
          <Link href="/help" className="flex min-h-[72px] items-center justify-between gap-3 rounded-[20px] bg-white px-5 py-4 shadow-[0_4px_14px_rgba(11,25,49,0.07)] transition hover:bg-[#f7f9fd] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 sm:px-7">
            <span><span className="block text-lg font-extrabold leading-tight text-navy">Help Centre</span><span className="block text-[15px] text-slate-text">Quick answers about tickets, paying and refunds</span></span>
            <IconChevronRight className="h-5 w-5 flex-none text-orange-text" />
          </Link>
        </div>
        <section className={panel}>
          <h2 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy">Write to us</h2>
          <p className="mt-1 text-base text-slate-text">We answer by email.</p>
          <ContactForm />
        </section>
      </div>
    </main>
  );
}
