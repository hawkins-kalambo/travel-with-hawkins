"use client";

import { useEffect, type MouseEvent, type ReactNode } from "react";
import Image from "next/image";
import { Banknote, Building2, Bus, CalendarDays, Car, House, LogOut, Menu, MessageSquareText, Route, ScanLine, Users, type LucideIcon } from "lucide-react";
import { logout } from "@/lib/auth";
import type { PortalTab } from "./types";

export type FrameLink = { tab: PortalTab; badge?: number };

/** Every page of the portal: its name, picture, and what it is for. */
export const PAGES: Record<Exclude<PortalTab, "trip" | "seats" | "add-trips" | "more">, { label: string; note: string; icon: LucideIcon; group: "Every day" | "Your service" | "Your company" }> = {
  home: { label: "Today", note: "What leaves next, and what to do", icon: House, group: "Every day" },
  timetable: { label: "Trips", note: "Trips on sale, and adding more", icon: CalendarDays, group: "Every day" },
  boarding: { label: "Boarding", note: "Check tickets at the bus", icon: ScanLine, group: "Every day" },
  bookings: { label: "Passengers", note: "Everyone who booked with you", icon: Users, group: "Every day" },
  messages: { label: "Messages", note: "Talk to Travel with Hawkins", icon: MessageSquareText, group: "Every day" },
  routes: { label: "Routes and prices", note: "Where you go, stop, and what you charge", icon: Route, group: "Your service" },
  buses: { label: "Buses and drivers", note: "Seats, photos and drivers", icon: Bus, group: "Your service" },
  services: { label: "Airport, taxi, car hire", note: "Other trips you offer", icon: Car, group: "Your service" },
  earnings: { label: "Money", note: "What you earned, and what we paid you", icon: Banknote, group: "Your company" },
  company: { label: "Company and team", note: "Logo, papers and who can sign in", icon: Building2, group: "Your company" },
};
export type Page = keyof typeof PAGES;
const GROUPS = ["Every day", "Your service", "Your company"] as const;
/** On a phone the first four of these a person may use sit at the bottom. */
const BY_THUMB: Page[] = ["home", "timetable", "boarding", "earnings", "bookings", "messages"];

export function thumbTabs(links: FrameLink[]): Page[] {
  return BY_THUMB.filter((page) => links.some((link) => link.tab === page)).slice(0, 4);
}

export async function signOut() {
  await logout();
  window.location.assign("/operator/login");
}

function Logo({ name, url, className }: { name: string; url: string | null; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
  if (url) return <img src={url} alt="" className={`${className} flex-none bg-white object-contain p-0.5`} />;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join("");
  return <span aria-hidden="true" className={`${className} grid flex-none place-items-center bg-orange text-[15px] font-extrabold text-navy-midnight`}>{initials || "TW"}</span>;
}

function Badge({ count }: { count: number }) {
  return (
    <span className="grid h-5 min-w-5 flex-none place-items-center rounded-full bg-orange px-1 text-xs font-bold text-navy-midnight">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> new</span>
    </span>
  );
}

/** The name of a page used many times a day: short, so the work starts higher. The road is for Today and for one trip, where the coach shows something. */
export function PlainBand({ title, note }: { title: string; note: string }) {
  return (
    <section className="bg-navy text-white">
      <div className="mx-auto max-w-6xl px-4 py-4 sm:px-8 lg:py-6">
        <h1 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] lg:text-[30px]">{title}</h1>
        <p className="mt-0.5 text-[15px] leading-snug text-[#dbe4f2]">{note}</p>
      </div>
    </section>
  );
}

/** The top of a page, and the page under it. */
export function WithBand({ band, children }: { band: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="print:hidden">{band}</div>
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:px-8 lg:pb-16 lg:pt-7 print:p-0">{children}</main>
    </>
  );
}

/**
 * The frame of the operator portal. On a computer the menu stands on the
 * left, because an office uses every page. On a phone the four pages used at
 * the bus sit under the thumb, and More holds the rest.
 */
export default function OperatorFrame({
  name,
  role,
  logoUrl,
  links,
  current,
  onGo,
  band,
  children,
}: {
  name: string;
  role: string;
  logoUrl: string | null;
  links: FrameLink[];
  /** The page that is open; a trip belongs to Trips. */
  current: Page | "more";
  onGo: (tab: PortalTab) => void;
  /** Left out by a page that brings its own (one trip). */
  band?: ReactNode;
  children: ReactNode;
}) {
  const thumbs = thumbTabs(links);
  const badge = (page: Page) => links.find((link) => link.tab === page)?.badge ?? 0;
  const hidden = links.filter((link) => !thumbs.includes(link.tab as Page));
  const go = (tab: PortalTab) => (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    onGo(tab);
  };
  // A new page starts at its top.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [current]);

  return (
    <div className="min-h-screen bg-off-white text-navy-midnight lg:flex">
      <aside className="sticky top-0 hidden h-screen w-[272px] flex-none flex-col overflow-y-auto bg-navy-midnight px-3.5 py-5 text-white print:hidden lg:flex">
        <div className="flex items-center gap-3 px-2">
          <Logo name={name} url={logoUrl} className="h-11 w-11 rounded-xl" />
          <span className="min-w-0 leading-tight">
            <span className="block text-base font-extrabold [overflow-wrap:anywhere]">{name}</span>
            <span className="block text-[13px] capitalize text-[#c3cfe1]">{role.replace(/_/g, " ")}</span>
          </span>
        </div>
        <nav aria-label="Operator portal" className="mt-6 grid gap-5">
          {GROUPS.map((group) => {
            const pages = (Object.keys(PAGES) as Page[]).filter((page) => PAGES[page].group === group && links.some((link) => link.tab === page));
            if (!pages.length) return null;
            return (
              <div key={group}>
                <p className="px-3 pb-1 text-[13px] text-[#9fb0cb]">{group}</p>
                <ul className="grid gap-0.5">
                  {pages.map((page) => {
                    const { icon: Icon, label } = PAGES[page];
                    const now = page === current;
                    return (
                      <li key={page}>
                        <a href={`#${page}`} onClick={go(page)} aria-current={now ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold leading-tight transition focus-visible:outline-2 focus-visible:outline-orange ${now ? "bg-white text-navy" : "text-[#dbe4f2] hover:bg-white/10 hover:text-white"}`}>
                          <Icon size={19} strokeWidth={2.1} aria-hidden="true" className={now ? "text-orange-text" : ""} />
                          <span className="flex-1">{label}</span>
                          {badge(page) > 0 && <Badge count={badge(page)} />}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="mt-auto pt-6">
          <button type="button" onClick={() => void signOut()} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-[#dbe4f2] transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-orange">
            <LogOut size={19} aria-hidden="true" /> Sign out
          </button>
          <p className="mt-3 flex items-center gap-2 px-3 text-[13px] text-[#9fb0cb]">
            <Image src="/logo-white.png" width={20} height={20} className="h-5 w-5 object-contain" alt="" /> Travel with Hawkins
          </p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="border-b border-border-light bg-white print:hidden lg:hidden">
          <div className="flex h-16 items-center gap-2.5 px-4 sm:px-8">
            <Logo name={name} url={logoUrl} className="h-10 w-10 rounded-[10px]" />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-base font-extrabold text-navy">{name}</span>
              <span className="block truncate text-[13px] text-slate-text">Travel with Hawkins operator</span>
            </span>
            <a href="#messages" onClick={go("messages")} aria-label={badge("messages") ? `Messages, ${badge("messages")} new` : "Messages"} className="relative grid h-11 w-11 flex-none place-items-center rounded-full text-navy transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
              <MessageSquareText size={23} aria-hidden="true" />
              {badge("messages") > 0 && <span className="absolute right-0 top-0"><Badge count={badge("messages")} /></span>}
            </a>
          </div>
        </header>

        {band ? <WithBand band={band}>{children}</WithBand> : children}
      </div>

      <nav aria-label="Operator portal menu" className="fixed inset-x-0 bottom-0 z-30 border-t border-border-light bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_14px_rgba(11,25,49,0.06)] print:hidden lg:hidden">
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${thumbs.length + 1}, minmax(0, 1fr))` }}>
          {[...thumbs, "more" as const].map((page) => {
            const Icon = page === "more" ? Menu : PAGES[page].icon;
            const now = page === current || (page === "more" && !thumbs.includes(current as Page));
            const dot = page === "more" && hidden.some((link) => link.tab !== "messages" && link.badge);
            return (
              <li key={page}>
                <a href={`#${page}`} onClick={go(page)} aria-current={now ? "page" : undefined} className={`flex h-[66px] flex-col items-center justify-center gap-1 text-[13px] font-semibold leading-none ${now ? "text-navy" : "text-slate-text"}`}>
                  <span className={`relative grid h-8 w-12 place-items-center rounded-full ${now ? "bg-orange text-navy-midnight" : ""}`}>
                    <Icon size={21} strokeWidth={2.1} aria-hidden="true" />
                    {dot && <span className="absolute right-1.5 top-0 h-2.5 w-2.5 rounded-full bg-orange ring-2 ring-white"><span className="sr-only">Something to do</span></span>}
                  </span>
                  {page === "more" ? "More" : PAGES[page].label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
