"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { LogOut, type LucideIcon } from "lucide-react";

export type PortalLink = { key: string; label: string; href: string; icon: LucideIcon; badge?: number };

/**
 * The frame of a signed-in area: logo and menu at the top, and on a phone the
 * same menu as tabs along the bottom, within reach of a thumb. The customer
 * account and the board portal both use it.
 */
export default function PortalShell({
  area,
  home,
  links,
  active,
  person,
  menu = [],
  onSignOut,
  band,
  children,
}: {
  area: string;
  home: string;
  links: PortalLink[];
  active: string;
  person: { name: string; pictureUrl?: string | null } | null;
  /** Extra links under the person's initials. */
  menu?: { label: string; href: string }[];
  onSignOut: () => void;
  band: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const initials = (person?.name ?? "").split(/\s+/).filter((word) => !/^(mr|mrs|ms|miss|dr|prof|rev)\.?$/i.test(word)).map((word) => word[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-off-white text-navy-midnight">
      <header className="relative z-30 border-b print:static border-border-light bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8 lg:h-[72px]">
          <Link href={home} className="flex min-h-11 min-w-0 items-center gap-2.5">
            <Image src="/logo.png" width={40} height={40} className="h-9 w-9 flex-none object-contain" alt="" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-base font-extrabold text-navy">{area}</span>
              <span className="block truncate text-[13px] text-slate-text">Travel with Hawkins</span>
            </span>
          </Link>
          <nav aria-label={area} className="ml-6 hidden flex-1 gap-1 lg:flex">
            {links.map((link) => (
              <Link
                key={link.key}
                href={link.href}
                aria-current={link.key === active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] font-semibold transition ${link.key === active ? "bg-[#e4ecf7] text-navy" : "text-[#43566a] hover:bg-[#eef3fa]"}`}
              >
                {link.label}
                {link.badge ? <Badge count={link.badge} /> : null}
              </Link>
            ))}
          </nav>
          <div ref={menuRef} className="relative ml-auto">
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-label="Your account"
              className="grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-navy text-[15px] font-extrabold text-white transition hover:bg-navy-midnight focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"
            >
              {person?.pictureUrl ? <Image src={person.pictureUrl} width={44} height={44} className="h-11 w-11 object-cover" alt="" /> : initials || "Me"}
            </button>
            {open && (
              <div className="absolute right-0 top-[52px] w-60 overflow-hidden rounded-2xl bg-white py-2 shadow-[0_16px_40px_rgba(11,25,49,0.22)] ring-1 ring-border-light">
                {person?.name && <p className="truncate border-b border-border-light px-4 pb-2.5 pt-1.5 text-[15px] font-bold">{person.name}</p>}
                {menu.map((item) => (
                  <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center px-4 text-[15px] font-semibold hover:bg-[#eef3fa]">
                    {item.label}
                  </Link>
                ))}
                <button type="button" onClick={onSignOut} className="flex min-h-11 w-full items-center gap-2 px-4 text-left text-[15px] font-semibold text-red-700 hover:bg-red-50">
                  <LogOut size={17} aria-hidden="true" /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {band}
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:px-8 lg:pb-20 lg:pt-8">{children}</main>

      <nav aria-label={`${area} menu`} className="fixed inset-x-0 bottom-0 z-30 border-t border-border-light bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_14px_rgba(11,25,49,0.06)] print:hidden lg:hidden">
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}>
          {links.map((link) => {
            const Icon = link.icon;
            const now = link.key === active;
            return (
              <li key={link.key}>
                <Link href={link.href} aria-current={now ? "page" : undefined} className={`flex h-[66px] flex-col items-center justify-center gap-1 ${links.length > 5 ? "text-xs tracking-[-0.01em]" : "text-[13px]"} font-semibold leading-none ${now ? "text-navy" : "text-slate-text"}`}>
                  <span className={`relative grid h-8 w-12 place-items-center rounded-full ${now ? "bg-orange text-navy-midnight" : ""}`}>
                    <Icon size={21} strokeWidth={2.1} aria-hidden="true" />
                    {link.badge ? <span className="absolute -right-0.5 -top-1"><Badge count={link.badge} /></span> : null}
                  </span>
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function Badge({ count }: { count: number }) {
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-navy px-1 text-xs font-bold text-white ring-2 ring-white">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> new</span>
    </span>
  );
}
