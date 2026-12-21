"use client";

import Image from "next/image";
import { logout } from "@/lib/auth";
import type { PortalTab } from "./types";

export type NavItem = { tab: PortalTab; label: string; badge?: string };

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

async function signOut() {
  await logout();
  window.location.assign("/operator/login");
}

/**
 * The operator portal's navigation: a navy sidebar on a computer, and a
 * header with a row of tabs that scrolls sideways on a phone.
 */
function Badge({ name, logoUrl, size }: { name: string; logoUrl?: string | null; size: "lg" | "sm" }) {
  const box = size === "lg" ? "h-10 w-10 rounded-xl" : "h-9 w-9 rounded-lg";
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
      <img src={logoUrl} alt={`${name} logo`} className={`${box} shrink-0 bg-white object-contain p-0.5`} />
    );
  }
  return (
    <div className={`flex ${box} shrink-0 items-center justify-center text-sm font-bold ${size === "lg" ? "bg-orange text-navy" : "bg-navy text-xs text-white"}`} aria-hidden>
      {initials(name) || "TW"}
    </div>
  );
}

export default function PortalNav({ name, role, items, current, onGo, logoUrl }: { name: string; role: string; items: NavItem[]; current: PortalTab; onGo: (tab: PortalTab) => void; logoUrl?: string | null }) {
  const roleLabel = role.replace(/_/g, " ");
  return (
    <>
      {/* Computer: sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-6 bg-navy px-3.5 py-5 text-white lg:flex">
        <div className="flex items-center gap-3 px-1.5">
          <Badge name={name} logoUrl={logoUrl} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{name}</p>
            <p className="text-xs capitalize text-slate-300">Operator portal · {roleLabel}</p>
          </div>
        </div>
        <nav aria-label="Operator portal" className="flex flex-col gap-0.5">
          {items.map((item) => {
            const active = item.tab === current;
            return (
              <a
                key={item.tab}
                href={`#${item.tab}`}
                onClick={(e) => { e.preventDefault(); onGo(item.tab); }}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 text-sm transition ${active ? "bg-white/15 font-semibold text-white" : "text-slate-200 hover:bg-white/10 hover:text-white"}`}
              >
                {item.label}
                {item.badge && <span className="rounded-full bg-orange px-2 py-0.5 text-[11px] font-bold text-navy">{item.badge}</span>}
              </a>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-2 px-1.5">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Image src="/logo.png" width={20} height={20} className="h-5 w-5 rounded-full object-cover" alt="" />
            Travel with Hawkins
          </div>
          <button type="button" onClick={() => void signOut()} className="min-h-10 rounded-xl border border-white/25 px-3 text-left text-sm font-semibold text-white hover:bg-white/10">
            Sign out
          </button>
        </div>
      </aside>

      {/* Phone and tablet: header and tab row */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Badge name={name} logoUrl={logoUrl} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
              <p className="text-[11px] capitalize text-slate-500">Operator portal · {roleLabel}</p>
            </div>
          </div>
          <button type="button" onClick={() => void signOut()} className="min-h-10 shrink-0 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-700">
            Sign out
          </button>
        </div>
        <nav aria-label="Operator portal" className="-mb-px flex gap-1 overflow-x-auto px-2 [scrollbar-width:none]">
          {items.map((item) => {
            const active = item.tab === current;
            return (
              <a
                key={item.tab}
                href={`#${item.tab}`}
                onClick={(e) => { e.preventDefault(); onGo(item.tab); }}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm whitespace-nowrap ${active ? "border-orange font-semibold text-navy" : "border-transparent text-slate-600"}`}
              >
                {item.label}
                {item.badge && <span className="rounded-full bg-orange px-1.5 py-0.5 text-[10px] font-bold text-navy">{item.badge}</span>}
              </a>
            );
          })}
        </nav>
      </header>
    </>
  );
}
