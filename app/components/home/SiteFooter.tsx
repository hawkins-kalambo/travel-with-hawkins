import Image from "next/image";
import Link from "next/link";
import { IconMail, IconPhone, IconWhatsApp } from "../Icon";
import { whatsappUrl } from "../WhatsAppButton";

const CONTACT_EMAIL = "contact@travelwithhawkins.com";
const CONTACT_PHONES = [
  { href: "tel:+265886470843", label: "0886 470 843" },
  { href: "tel:+265989127308", label: "0989 127 308" },
];

const BOOK_LINKS: Array<[string, string]> = [
  ["Bus tickets", "/trips"],
  ["Car hire", "/car-hire"],
  ["Airport & taxi", "/airport-taxi"],
  ["Tours", "/tours"],
  ["Visiting Malawi", "/visit-malawi"],
  ["All routes", "/routes"],
];

const HELP_LINKS: Array<[string, string]> = [
  ["Find my booking", "/payment"],
  ["My account", "/customer/login"],
  ["Refunds and safety", "/refunds"],
  ["Contact us", "/contact"],
];

const COMPANY_LINKS: Array<[string, string]> = [
  ["About us", "/about"],
  ["List your buses or cars", "/operator/register"],
  ["Become an ambassador", "/ambassador/apply"],
  ["Terms & Conditions", "/terms"],
  ["Privacy Policy", "/privacy"],
];

const linkClass = "inline-flex min-h-8 items-center text-muted-bluegray transition hover:text-white focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange";

function FooterLinks({ title, links, className }: { title: string; links: Array<[string, string]>; className?: string }) {
  return (
    <nav aria-label={`Footer: ${title}`} className={className}>
      <h2 className="text-sm font-extrabold text-white">{title}</h2>
      <ul className="mt-2 space-y-0.5 text-sm sm:mt-4 sm:space-y-2">
        {links.map(([label, href]) => (
          <li key={label}>
            <Link href={href} className={linkClass}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer id="contact" className="scroll-mt-24 overflow-hidden border-t-2 border-orange bg-navy-midnight text-white">
      <div className="border-b border-white/10 px-4 py-4 sm:px-8 sm:py-6">
        <div className="mx-auto grid max-w-[1120px] gap-2 md:grid-cols-3 md:gap-3">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex min-h-14 items-center gap-3 rounded-xl border border-green-400/30 bg-green-500/10 px-3.5 py-2 transition sm:px-4 sm:py-3 hover:-translate-y-0.5 hover:border-green-300/60 hover:bg-green-500/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-300/40"
            aria-label="Chat with Travel With Hawkins on WhatsApp"
          >
            <span className="grid h-9 w-9 shrink-0 sm:h-11 sm:w-11 place-items-center rounded-lg bg-[#168c4b] text-white shadow-md shadow-green-950/25">
              <IconWhatsApp className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-black">WhatsApp</span>
              <span className="block text-xs text-muted-bluegray">Chat with us anytime</span>
            </span>
          </a>

          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="group flex min-h-14 min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 transition sm:px-4 sm:py-3 hover:-translate-y-0.5 hover:border-orange/40 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"
          >
            <span className="grid h-9 w-9 shrink-0 sm:h-11 sm:w-11 place-items-center rounded-lg bg-orange text-white">
              <IconMail className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-black">Email</span>
              <span className="block truncate text-xs text-muted-bluegray">{CONTACT_EMAIL}</span>
            </span>
          </a>

          <a
            href={CONTACT_PHONES[0].href}
            className="group flex min-h-14 items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 transition sm:px-4 sm:py-3 hover:-translate-y-0.5 hover:border-orange/40 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"
          >
            <span className="grid h-9 w-9 shrink-0 sm:h-11 sm:w-11 place-items-center rounded-lg bg-orange text-white">
              <IconPhone className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-black">Call Us</span>
              <span className="block text-xs text-muted-bluegray">{CONTACT_PHONES[0].label}</span>
            </span>
          </a>
        </div>
      </div>

      <div className="border-b border-white/10 px-4 py-8 sm:px-8 sm:py-14">
        <div className="mx-auto grid max-w-[1120px] grid-cols-2 gap-x-6 gap-y-7 sm:gap-10 lg:grid-cols-4 lg:gap-8">
          <div className="col-span-2 sm:col-span-1">
            <Link href="/" className="inline-flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
              <Image src="/logo-white.png" width={64} height={64} className="h-14 w-14 object-contain" alt="Travel With Hawkins logo" />
              <span className="leading-tight">
                <span className="block text-2xl font-extrabold">Travel</span>
                <span className="block text-sm font-semibold text-muted-bluegray">with Hawkins</span>
              </span>
            </Link>
            <p className="mt-5 max-w-sm text-sm leading-6 text-muted-bluegray">
              Bus tickets, car hire, airport pickups and tours across Malawi, booked in one place.
            </p>
            <p className="mt-3 text-xs font-black uppercase tracking-[0.18em] text-orange">Safe Journeys. Trusted Service.</p>
            <a
              href="https://tourist.com/p/111604?s=website"
              target="_blank"
              rel="noopener"
              className="mt-5 inline-block rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"
            >
              {/* Plain <img>: Tourist.com serves a live SVG badge, so next/image would add nothing. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://badge.tourist.com/badge/111604.svg?variant=award&theme=dark&msg=discount&lang=en&v=2"
                width={132}
                height={156}
                alt="Tourist Friendly – verified partner on Tourist.com"
                className="h-auto w-[132px] max-w-full border-0"
              />
            </a>
          </div>

          <FooterLinks title="Book" links={BOOK_LINKS} className="row-span-2 sm:row-span-1" />
          <FooterLinks title="Help" links={HELP_LINKS} />
          <FooterLinks title="Company" links={COMPANY_LINKS} />
        </div>
      </div>

      <div className="px-4 py-5 sm:px-8">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-3 text-xs text-muted-bluegray sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} Travel with Hawkins. All rights reserved.</p>
          <div className="flex gap-5">
            <Link href="/terms" className="transition hover:text-orange focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">Terms & Conditions</Link>
            <Link href="/privacy" className="transition hover:text-orange focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">Privacy Policy</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
