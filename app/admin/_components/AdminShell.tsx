"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, BarChart3, BellRing, Building2, Bus, FileCheck2, Headset, Home, Landmark, LogOut, MapPinned, Megaphone, Menu, MessageCircle, MessagesSquare, Phone, Search, Settings, ShieldCheck, Tag as TagIcon, Ticket, UserPlus, Users, Wallet, X, type LucideIcon } from "lucide-react";
import { logout } from "@/lib/auth";
import { activeLink, adminNav, waitingFor, type AdminGroup, type AdminLink } from "@/lib/adminNav";
import { useAdmin } from "./AdminProvider";
import FindBox from "./FindBox";

const ICONS: Record<string, LucideIcon> = {
  "/admin": Home,
  "/admin/bookings": Ticket,
  "/admin/trips": Bus,
  "/admin/requests": Phone,
  "/admin/communication": MessageCircle,
  "/admin/operator-messages": Headset,
  "/admin/automatic-messages": BellRing,
  "/admin/broadcast": Megaphone,
  "/admin/operators": Building2,
  "/admin/route-reviews": MapPinned,
  "/admin/payouts": Wallet,
  "/admin/incidents": AlertTriangle,
  "/admin/applications": UserPlus,
  "/admin/ambassadors": Users,
  "/admin/commission-rates": Wallet,
  "/admin/referral-bookings": TagIcon,
  "/admin/referrals": FileCheck2,
  "/admin/reports": BarChart3,
  "/admin/students": Users,
  "/admin/board": Landmark,
  "/admin/settings": Settings,
  "/admin/users": ShieldCheck,
  "/admin/business-configuration/routes-and-fares": MapPinned,
};
const ROLE_WORDS: Record<string, string> = { super_admin: "Super admin", admin: "Admin", university_admin: "University admin", viewer: "Can look only" };
const IDLE_MS = 15 * 60 * 1000;

function Count({ n, dark = false }: { n: number; dark?: boolean }) {
  if (!n) return null;
  return <span className={`grid h-[22px] min-w-[22px] flex-none place-items-center rounded-full px-1.5 text-[13px] font-extrabold tabular-nums ${dark ? "bg-orange text-navy-midnight" : "bg-navy text-white"}`}>{n > 99 ? "99+" : n}<span className="sr-only"> waiting</span></span>;
}

/** The whole menu, on a phone. */
function PhoneMenu({ groups, active, counts, person, onClose, onSignOut }: { groups: AdminGroup[]; active: string | null; counts: Record<string, number>; person: string; onClose: () => void; onSignOut: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={box} aria-label="Menu" onCancel={(event) => { event.preventDefault(); onClose(); }} className="m-0 h-full max-h-none w-full max-w-none bg-off-white p-0 text-navy-midnight backdrop:bg-navy-midnight/60">
      <div className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-border-light bg-white px-4">
        <p className="text-lg font-extrabold text-navy">Menu</p>
        <button type="button" autoFocus onClick={onClose} aria-label="Close the menu" className="-mr-2 grid h-11 w-11 place-items-center rounded-full text-navy hover:bg-[#eef3fa]"><X size={24} aria-hidden="true" /></button>
      </div>
      <nav aria-label="All pages" className="grid gap-5 px-4 pb-10 pt-4">
        {groups.map((group) => (
          <section key={group.title}>
            <h2 className="px-1 text-[15px] font-bold text-slate-text">{group.title}</h2>
            <ul className="mt-1.5 overflow-hidden rounded-[18px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
              {group.links.map((link) => {
                const Icon = ICONS[link.href] ?? MessagesSquare;
                return (
                  <li key={link.href} className="border-t border-[#e6ebf3] first:border-0">
                    <Link href={link.href} onClick={onClose} aria-current={link.href === active ? "page" : undefined} className={`flex min-h-[54px] items-center gap-3.5 px-4 text-base font-bold ${link.href === active ? "bg-[#eef3fa] text-navy" : ""}`}>
                      <Icon size={21} aria-hidden="true" className={`flex-none ${link.href === active ? "text-orange-text" : "text-navy"}`} /> <span className="min-w-0 flex-1">{link.label}</span> <Count n={waitingFor(link, counts)} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <button type="button" onClick={onSignOut} className="flex min-h-[54px] items-center gap-3.5 rounded-[18px] bg-white px-4 text-left text-base font-bold text-red-700 shadow-[0_4px_14px_rgba(11,25,49,0.07)]"><LogOut size={21} aria-hidden="true" /> Sign out{person && <span className="min-w-0 truncate font-normal text-slate-text">{person}</span>}</button>
      </nav>
    </dialog>
  );
}

/**
 * The frame of the admin portal: the whole menu beside the page on a
 * computer, and on a phone the four pages used all day along the bottom,
 * with the rest one tap away. The search box is on every page.
 */
export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/admin";
  const router = useRouter();
  const { role, name, counts } = useAdmin();
  const [finding, setFinding] = useState(false);
  const [menu, setMenu] = useState(false);
  const groups = role ? adminNav(role) : [];
  const active = activeLink(groups, pathname);
  const links = groups.flatMap((group) => group.links);
  const tabs = ["/admin", "/admin/bookings", "/admin/trips", "/admin/communication"].map((href) => links.find((link) => link.href === href)).filter((link): link is AdminLink => Boolean(link));
  const elsewhere = links.filter((link) => !tabs.includes(link)).reduce((total, link) => total + waitingFor(link, counts), 0);

  const signOut = async () => {
    await logout();
    router.push("/admin/login");
  };

  // A phone left on a table signs itself out.
  useEffect(() => {
    let timer: number | undefined;
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void logout().then(() => router.push("/admin/login")), IDLE_MS);
    };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"] as const;
    events.forEach((event) => window.addEventListener(event, restart, { passive: true }));
    restart();
    return () => {
      events.forEach((event) => window.removeEventListener(event, restart));
      window.clearTimeout(timer);
    };
  }, [router]);
  useEffect(() => {
    const find = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      setFinding(true);
    };
    window.addEventListener("keydown", find);
    return () => window.removeEventListener("keydown", find);
  }, []);

  return (
    <div className="min-h-screen bg-off-white text-navy-midnight lg:grid lg:grid-cols-[248px_minmax(0,1fr)] print:block">
      <aside className="hidden bg-navy-midnight text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col print:!hidden">
        <Link href="/admin" className="flex h-[72px] flex-none items-center gap-3 px-5">
          <Image src="/logo-white.png" width={40} height={40} className="h-9 w-9 object-contain" alt="" />
          <span className="leading-tight"><span className="block text-base font-extrabold">Admin</span><span className="block text-[13px] text-[#b9c8df]">Travel with Hawkins</span></span>
        </Link>
        <nav aria-label="Admin" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 [scrollbar-color:#33496f_transparent] [scrollbar-width:thin]">
          {groups.map((group) => (
            <section key={group.title} className="pt-4 first:pt-1">
              <h2 className="px-3 pb-1 text-[13px] font-semibold text-[#8fa3c3]">{group.title}</h2>
              <ul>
                {group.links.map((link) => {
                  const Icon = ICONS[link.href] ?? MessagesSquare;
                  const on = link.href === active;
                  return (
                    <li key={link.href}>
                      <Link href={link.href} aria-current={on ? "page" : undefined} className={`flex min-h-10 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange ${on ? "bg-white text-navy" : "text-[#dbe4f2] hover:bg-white/10"}`}>
                        <Icon size={18} aria-hidden="true" className={`flex-none ${on ? "text-orange-text" : "text-[#8fa3c3]"}`} /> <span className="min-w-0 flex-1 truncate">{link.label}</span> <Count n={waitingFor(link, counts)} dark={!on} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
        <div className="flex flex-none items-center gap-2 border-t border-white/10 py-3 pl-5 pr-3">
          <p className="min-w-0 flex-1 leading-tight"><span className="block truncate text-[15px] font-bold">{name}</span><span className="block text-[13px] text-[#b9c8df]">{role ? ROLE_WORDS[role] ?? "" : ""}</span></p>
          <button type="button" onClick={() => void signOut()} aria-label="Sign out" title="Sign out" className="grid h-11 w-11 flex-none place-items-center rounded-xl text-[#dbe4f2] transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"><LogOut size={19} aria-hidden="true" /></button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-border-light bg-white print:hidden">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 lg:h-[72px] lg:px-8">
            <Link href="/admin" className="flex min-h-11 items-center gap-2.5 lg:hidden">
              <Image src="/logo.png" width={40} height={40} className="h-9 w-9 flex-none object-contain" alt="" />
              <span className="leading-tight"><span className="block text-base font-extrabold text-navy">Admin</span><span className="block text-[13px] text-slate-text">Travel with Hawkins</span></span>
            </Link>
            <button type="button" onClick={() => setFinding(true)} className="ml-auto inline-flex h-11 items-center gap-3 rounded-xl px-2.5 text-navy transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 lg:ml-0 lg:h-12 lg:w-full lg:max-w-md lg:border-[1.5px] lg:border-[#b9c5d8] lg:px-4 lg:text-slate-text lg:hover:border-navy lg:hover:bg-white">
              <Search size={22} aria-hidden="true" className="flex-none" />
              <span className="sr-only text-base lg:not-sr-only">Name, phone or booking number</span>
              <kbd className="ml-auto hidden rounded-md bg-[#eef3fa] px-1.5 py-0.5 font-sans text-[13px] font-semibold text-[#43566a] xl:block">Ctrl K</kbd>
            </button>
          </div>
        </header>
        <main className="mx-auto w-full min-w-0 max-w-7xl px-4 pb-28 pt-5 lg:px-8 lg:pb-16 lg:pt-8 print:p-0">{children}</main>
      </div>

      <nav aria-label="Main pages" className="fixed inset-x-0 bottom-0 z-30 border-t border-border-light bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_14px_rgba(11,25,49,0.06)] lg:hidden print:hidden">
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
          {tabs.map((link) => {
            const Icon = ICONS[link.href];
            const on = link.href === active;
            const waiting = waitingFor(link, counts);
            return (
              <li key={link.href}>
                <Link href={link.href} aria-current={on ? "page" : undefined} className={`flex h-[66px] flex-col items-center justify-center gap-1 text-[13px] font-semibold leading-none ${on ? "text-navy" : "text-slate-text"}`}>
                  <span className={`relative grid h-8 w-12 place-items-center rounded-full ${on ? "bg-orange text-navy-midnight" : ""}`}><Icon size={21} strokeWidth={2.1} aria-hidden="true" />{waiting > 0 && <span className="absolute -right-3.5 -top-1.5 rounded-full ring-2 ring-white"><Count n={waiting} /></span>}</span>
                  {link.href === "/admin/communication" ? "Messages" : link.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setMenu(true)} aria-expanded={menu} className={`flex h-[66px] w-full flex-col items-center justify-center gap-1 text-[13px] font-semibold leading-none ${active && !tabs.some((link) => link.href === active) ? "text-navy" : "text-slate-text"}`}>
              <span className={`relative grid h-8 w-12 place-items-center rounded-full ${active && !tabs.some((link) => link.href === active) ? "bg-orange text-navy-midnight" : ""}`}><Menu size={21} strokeWidth={2.1} aria-hidden="true" />{elsewhere > 0 && <span className="absolute -right-2 -top-1.5 rounded-full ring-2 ring-white"><Count n={elsewhere} /></span>}</span>
              Menu
            </button>
          </li>
        </ul>
      </nav>
      {menu && <PhoneMenu groups={groups} active={active} counts={counts} person={name} onClose={() => setMenu(false)} onSignOut={() => void signOut()} />}
      {finding && <FindBox groups={groups} onClose={() => setFinding(false)} />}
    </div>
  );
}
