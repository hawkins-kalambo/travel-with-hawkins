"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authFetch, logout } from "@/lib/auth";

type NavLink = { href: string; label: string };
type NavGroup = { title: string; links: NavLink[] };

// Grouped by job (overhaul plan, phase 5). The groups show as headings on a
// computer; on a phone the links stay one scrolling row.
const NAV_GROUPS: NavGroup[] = [
  { title: "Today", links: [{ href: "/admin", label: "Work queue" }] },
  {
    title: "Bookings",
    links: [
      { href: "/admin/bookings", label: "Bookings" },
      { href: "/admin/requests", label: "Customer requests" },
      { href: "/admin/trips", label: "Trips" },
      { href: "/admin/students", label: "Students" },
    ],
  },
  {
    title: "Partners",
    links: [
      { href: "/admin/operators", label: "Operators" },
      { href: "/admin/route-reviews", label: "Route reviews" },
      { href: "/admin/payouts", label: "Payouts" },
    ],
  },
  {
    title: "Messages",
    links: [
      { href: "/admin/operator-messages", label: "Operator messages" },
      { href: "/admin/communication", label: "Customer inbox" },
      { href: "/admin/automatic-messages", label: "Automatic messages" },
      { href: "/admin/broadcast", label: "Broadcast" },
    ],
  },
  {
    title: "Ambassadors",
    links: [
      { href: "/admin/applications", label: "Applications" },
      { href: "/admin/ambassadors", label: "Ambassadors" },
      { href: "/admin/referral-bookings", label: "Referral bookings" },
      { href: "/admin/referrals", label: "Referrals" },
      { href: "/admin/commission-rates", label: "Commission rates" },
    ],
  },
  { title: "Board", links: [{ href: "/admin/board", label: "Board of Advisors" }] },
  {
    title: "Settings",
    links: [
      { href: "/admin/settings", label: "Settings" },
    ],
  },
  {
    title: "Reports",
    links: [
      { href: "/admin/reports", label: "Reports" },
      { href: "/admin/incidents", label: "Incidents" },
    ],
  },
];

const UNIVERSITY_ADMIN_NAV_LINKS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/trips", label: "Trips" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/business-configuration/routes-and-fares", label: "Routes & pickup points" },
  { href: "/admin/applications", label: "Applications" },
  { href: "/admin/ambassadors", label: "Ambassadors" },
  { href: "/admin/referral-bookings", label: "Referral bookings" },
  { href: "/admin/reports", label: "Reports" },
] as const;

/**
 * Shared nav shell for every admin page, including /admin itself (this
 * layout lives at app/admin/(sub)/layout.tsx and app/admin/(sub)/page.tsx
 * is the Overview page — the route group adds no URL segment, so that
 * file serves /admin directly, wrapped here same as every other admin
 * route). Previously each sub-page was an orphaned route with just a
 * "Back to admin" link and no persistent navigation, and /admin was a
 * 2,425-line monolith with its own separate sidebar; both are gone now.
 */
export default function AdminSubLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [role, setRole] = useState<string | undefined>(undefined);

  useEffect(() => {
    void authFetch("/api/profile")
      .then(async (response) => response.json() as Promise<{ profile?: { role?: string } }>)
      .then((body) => setRole(body.profile?.role))
      .catch(() => undefined);
  }, []);

  const isUniversityAdmin = role === "university_admin";

  // Unread operator messages, for the menu badge. Checking also tells the
  // system an admin is around, so operators' messages don't trigger an SMS.
  const [operatorUnread, setOperatorUnread] = useState(0);
  useEffect(() => {
    if (role === undefined || isUniversityAdmin) return;
    let cancelled = false;
    const check = () =>
      authFetch("/api/admin/operator-messages?peek=1")
        .then((r) => r.json() as Promise<{ unreadTotal?: number }>)
        .then((b) => { if (!cancelled) setOperatorUnread(b.unreadTotal ?? 0); })
        .catch(() => undefined);
    void check();
    const id = window.setInterval(check, 30_000);
    const onRead = () => void check();
    window.addEventListener("twh:operator-messages-read", onRead);
    return () => { cancelled = true; window.clearInterval(id); window.removeEventListener("twh:operator-messages-read", onRead); };
  }, [role, isUniversityAdmin]);
  const isSuperAdmin = role === "super_admin";
  // "admin" here covers both the legacy admins-table "admin" row and any
  // other non-university/non-viewer admin role — same set NAV_LINKS already
  // targets. Users is super_admin-only (mirrors canAccessAdminRoute in
  // lib/supabaseServer.ts and the manageUsers permission gate on the API);
  // Incidents/Feature flags are admin+super_admin, matching how every other
  // NAV_LINKS entry below is already scoped away from university_admin.
  const visibleGroups: NavGroup[] = isUniversityAdmin
    ? [{ title: "", links: [...UNIVERSITY_ADMIN_NAV_LINKS] }]
    : NAV_GROUPS.map((group) =>
        group.title === "Settings" && isSuperAdmin ? { ...group, links: [...group.links, { href: "/admin/users", label: "Team and roles" }] } : group
      );

  const handleLogout = async () => {
    await logout();
    router.push("/admin/login");
  };

  // Applies across every admin page now that they all route through this
  // layout. Previously lived only in the old monolith's page-shell code,
  // so the six pages already extracted from it before this one had no
  // idle auto-logout at all — restoring it here for all of them at once
  // rather than leaving that gap in place.
  useEffect(() => {
    const idleMs = 15 * 60 * 1000;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const resetTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void logout().then(() => router.push("/admin/login"));
      }, idleMs);
    };

    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"] as const;
    events.forEach((event) => window.addEventListener(event, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      events.forEach((event) => window.removeEventListener(event, resetTimer));
      if (timer) clearTimeout(timer);
    };
  }, [router]);

  return (
    <div className="min-h-screen bg-gray-100 lg:flex">
      <aside className="border-b border-white/10 bg-navy text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-3 px-4 py-4 lg:py-5">
          <Image src="/logo-white.png" width={40} height={40} className="h-9 w-9 object-contain lg:h-10 lg:w-10" alt="Travel with Hawkins logo" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">Admin Panel</p>
            <p className="text-sm font-semibold">Travel with Hawkins</p>
          </div>
          {/* Phones: logout sits in the top bar instead of its own row. */}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-lg px-3 py-2 text-sm font-semibold text-red-200 transition hover:bg-red-900/30 lg:hidden"
          >
            Logout
          </button>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:pb-6">
          {visibleGroups.map((group) => (
            <div key={group.title || "links"} className="contents lg:block lg:pb-2">
              {group.title && (
                <p className="hidden px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45 lg:block">{group.title}</p>
              )}
              {group.links.map((link) => {
                const active = link.href === "/admin" ? pathname === "/admin" : pathname?.startsWith(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex shrink-0 items-center rounded-lg px-3 py-2 text-sm font-semibold transition ${
                      active ? "bg-white/15 text-white lg:shadow-[inset_3px_0_0_var(--orange)]" : "text-white/75 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {link.label}
                    {link.href === "/admin/operator-messages" && operatorUnread > 0 && (
                      <span className="ml-2 rounded-full bg-orange px-1.5 py-0.5 text-[11px] font-bold text-navy" aria-label={`${operatorUnread} unread`}>
                        {operatorUnread}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="hidden border-t border-white/10 px-3 py-4 lg:block">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-red-200 transition hover:bg-red-900/30"
          >
            Logout
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <main className="mx-auto w-full min-w-0 max-w-7xl px-4 py-6 md:px-6">{children}</main>
      </div>
    </div>
  );
}
