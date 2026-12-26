// The admin portal's menu, by role. No database. Tested in adminNav.test.ts.
// Who may open a page is decided by the server (canAccessAdminRoute); this
// only leaves out what someone could not open anyway.

export type AdminLink = { href: string; label: string; /** Other words people look for. */ words?: string; /** Counted by the work list. */ waiting?: string[] };
export type AdminGroup = { title: string; links: AdminLink[] };

const GROUPS: AdminGroup[] = [
  {
    title: "Every day",
    links: [
      { href: "/admin", label: "Today", words: "home work queue dashboard waiting" },
      { href: "/admin/bookings", label: "Bookings", words: "ticket passenger traveller payment receipt refund", waiting: ["unpaid-soon"] },
      { href: "/admin/trips", label: "Trips", words: "bus departure passengers seats timetable" },
      { href: "/admin/requests", label: "Requests", words: "customer taxi airport car hire tour call back", waiting: ["customer-requests"] },
    ],
  },
  {
    title: "Messages",
    links: [
      { href: "/admin/communication", label: "Customers", words: "whatsapp chat inbox live chat support announcement", waiting: ["website-chat", "whatsapp"] },
      { href: "/admin/operator-messages", label: "Bus companies", words: "operator messages", waiting: ["operator-messages"] },
      { href: "/admin/automatic-messages", label: "Automatic messages", words: "sms reminder email switch" },
      { href: "/admin/broadcast", label: "Send to many", words: "broadcast sms" },
    ],
  },
  {
    title: "Bus companies",
    links: [
      { href: "/admin/operators", label: "Companies", words: "operator partner drivers buses documents photos", waiting: ["applications", "services", "vehicles", "media", "drivers", "documents"] },
      { href: "/admin/route-reviews", label: "Route reviews", words: "fare price stops approve", waiting: ["route-reviews"] },
      { href: "/admin/payouts", label: "Payouts", words: "pay operator money earnings", waiting: ["payouts"] },
      { href: "/admin/incidents", label: "Incidents", words: "accident safety problem", waiting: ["incidents"] },
    ],
  },
  {
    title: "Ambassadors",
    links: [
      { href: "/admin/applications", label: "Applications", words: "apply approve student", waiting: ["ambassador-applications"] },
      { href: "/admin/ambassadors", label: "Ambassadors", words: "code campus" },
      { href: "/admin/commission-rates", label: "Ambassador pay", words: "commission pay day rate money" },
      { href: "/admin/referral-bookings", label: "Bookings with a code", words: "referral" },
      { href: "/admin/referrals", label: "Referrals", words: "commission" },
    ],
  },
  {
    title: "Business",
    links: [
      { href: "/admin/reports", label: "Reports", words: "money revenue download pdf" },
      { href: "/admin/students", label: "Travellers", words: "students customers crm" },
      { href: "/admin/board", label: "Board of Advisors", words: "monthly report vote meeting advisor" },
      { href: "/admin/settings", label: "Settings", words: "booking fee universities routes fares rules notifications" },
      { href: "/admin/users", label: "Team and roles", words: "super admin user access" },
    ],
  },
];

const UNIVERSITY: AdminGroup[] = [
  {
    title: "Your university",
    links: [
      { href: "/admin", label: "Today", words: "home dashboard" },
      { href: "/admin/bookings", label: "Bookings" },
      { href: "/admin/trips", label: "Trips" },
      { href: "/admin/business-configuration/routes-and-fares", label: "Routes and pickup points" },
      { href: "/admin/applications", label: "Applications" },
      { href: "/admin/ambassadors", label: "Ambassadors" },
      { href: "/admin/referral-bookings", label: "Bookings with a code" },
      { href: "/admin/reports", label: "Reports" },
    ],
  },
];

export function adminNav(role: string | undefined): AdminGroup[] {
  if (role === "university_admin") return UNIVERSITY;
  if (role === "viewer") return [{ title: "Every day", links: GROUPS[0].links.slice(0, 3) }];
  return GROUPS.map((group) => ({ ...group, links: group.links.filter((link) => link.href !== "/admin/users" || role === "super_admin") }));
}

/** The link of the page that is open: the longest one that fits. */
export function activeLink(groups: AdminGroup[], pathname: string): string | null {
  const path = pathname.replace(/\/+$/, "") || "/admin";
  const fits = groups.flatMap((group) => group.links).filter((link) => path === link.href || (link.href !== "/admin" && path.startsWith(`${link.href}/`)));
  // Settings pages live in business-configuration and feature-flags.
  if (!fits.length && /^\/admin\/(business-configuration|feature-flags)/.test(path)) return "/admin/settings";
  return fits.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

export function waitingFor(link: AdminLink, counts: Record<string, number>): number {
  return (link.waiting ?? []).reduce((total, key) => total + (counts[key] ?? 0), 0);
}

/** Pages whose name or words start with what was typed. */
export function findPages(groups: AdminGroup[], typed: string): AdminLink[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || typed.trim().length < 2) return [];
  return groups.flatMap((group) => group.links.map((link) => ({ link, text: `${link.label} ${link.words ?? ""}`.toLowerCase().split(/\s+/) }))).filter(({ text }) => words.every((word) => text.some((one) => one.startsWith(word)))).map(({ link }) => link).slice(0, 5);
}
