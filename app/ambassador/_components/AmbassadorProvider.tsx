"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Banknote, House, MessageCircle, Share2, Users } from "lucide-react";
import { authFetch, logout } from "@/lib/auth";
import { firstNameOf, shareLink, totalsOf, type EarningTrip, type Referral, type Totals } from "@/lib/ambassadorEarnings";
import { DEFAULT_PAY, type PayPlan } from "@/lib/ambassadorPay";
import JourneyBand from "@/app/components/booking/JourneyBand";
import PortalShell, { type PortalLink } from "@/app/components/portal/PortalShell";
import { Panel, Say, textLink, today } from "@/app/components/portal/look";
import { primaryButton, secondaryButton } from "@/app/components/booking/styles";

export type Ambassador = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  university: string | null;
  faculty: string | null;
  program: string | null;
  year_of_study: number | null;
  student_id: string | null;
  profile_image_url: string | null;
  referral_code: string | null;
  status: string | null;
  created_at: string | null;
};

type Value = {
  me: Ambassador;
  code: string;
  /** Where the site is, for links people open elsewhere. */
  origin: string;
  link: string;
  people: Referral[];
  /** False when the list could not be loaded, so nobody reads "nobody yet". */
  peopleLoaded: boolean;
  totals: Totals;
  trips: EarningTrip[] | null;
  pay: PayPlan;
  reload: () => Promise<void>;
  setUnread: (count: number) => void;
};
const Context = createContext<Value | null>(null);
export function useAmbassador(): Value {
  const value = useContext(Context);
  if (!value) throw new Error("useAmbassador needs AmbassadorProvider");
  return value;
}

const PAGES: { path: string; key: string; title: (me: Ambassador) => string; subtitle: string; back?: { href: string; label: string } }[] = [
  { path: "/ambassador/dashboard", key: "home", title: (me) => `Hello, ${firstNameOf(me.full_name) || "ambassador"}`, subtitle: "Share your code. Earn when people travel." },
  { path: "/ambassador/share", key: "share", title: () => "Share your code", subtitle: "On WhatsApp, on your status, or face to face" },
  { path: "/ambassador/customers", key: "people", title: () => "People", subtitle: "Everyone who booked with your code" },
  { path: "/ambassador/commissions", key: "money", title: () => "Money", subtitle: "What you earned, and what is on its way" },
  { path: "/ambassador/communication", key: "messages", title: () => "Messages", subtitle: "Write to our team, and read our news" },
  { path: "/ambassador/profile", key: "profile", title: () => "Profile", subtitle: "Your details and your photo" },
  { path: "/ambassador/settings/security", key: "profile", title: () => "Change password", subtitle: "Keep your account yours", back: { href: "/ambassador/profile", label: "Back to your profile" } },
];

async function read<T>(url: string): Promise<{ status: number; data: (T & { success?: boolean; error?: string }) | null }> {
  try {
    const response = await authFetch(url, { cache: "no-store" });
    return { status: response.status, data: await response.json().catch(() => null) };
  } catch {
    return { status: 0, data: null };
  }
}

/** Loads the ambassador once for every page, and draws the frame around them. */
export default function AmbassadorProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const [me, setMe] = useState<Ambassador | null>(null);
  const [people, setPeople] = useState<Referral[] | null>(null);
  const [trips, setTrips] = useState<EarningTrip[] | null>(null);
  const [pay, setPay] = useState<PayPlan>(DEFAULT_PAY);
  const [unread, setUnread] = useState(0);
  const [origin, setOrigin] = useState("https://www.travelwithhawkins.com");
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<"offline" | "other" | null>(null);

  const load = useCallback(async () => {
    const profile = await read<{ profile?: Ambassador & { role?: string } }>("/api/profile");
    if (profile.status === 401) return router.replace("/ambassador/login");
    const person = profile.data?.profile;
    if (!person) return setProblem("offline");
    if (person.role !== "ambassador" || !person.referral_code) return setProblem("other");
    setMe(person);
    setProblem(null);
    const [referrals, mine] = await Promise.all([read<{ referrals?: Referral[] }>("/api/referrals"), read<{ trips?: EarningTrip[] | null; pay?: PayPlan }>("/api/ambassadors/me")]);
    setPeople(referrals.data?.success && Array.isArray(referrals.data.referrals) ? referrals.data.referrals : null);
    setTrips(mine.data?.trips ?? null);
    if (mine.data?.pay) setPay(mine.data.pay);
    setReady(true);
    const messages = await read<{ notifications?: { read_at?: string | null }[] }>("/api/communications");
    setUnread((messages.data?.notifications ?? []).filter((item) => !item.read_at).length);
  }, [router]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setOrigin(window.location.origin);
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const value = useMemo<Value | null>(() => {
    if (!me || !ready) return null;
    const code = me.referral_code ?? "";
    const rows = people ?? [];
    return { me, code, origin, link: shareLink(origin, code), people: rows, peopleLoaded: people !== null, totals: totalsOf(rows, today()), trips, pay, reload: load, setUnread };
  }, [me, ready, people, trips, pay, origin, load]);

  const page = PAGES.find((item) => pathname.startsWith(item.path)) ?? PAGES[0];
  const links: PortalLink[] = [
    { key: "home", label: "Home", href: "/ambassador/dashboard", icon: House },
    { key: "share", label: "Share", href: "/ambassador/share", icon: Share2 },
    { key: "people", label: "People", href: "/ambassador/customers", icon: Users },
    { key: "money", label: "Money", href: "/ambassador/commissions", icon: Banknote },
    { key: "messages", label: "Messages", href: "/ambassador/communication", icon: MessageCircle, badge: unread },
  ];
  const signOut = () => void logout().then(() => router.push("/ambassador/login"));

  if (problem === "other") {
    return (
      <PortalShell area="Ambassadors" home="/" links={[]} active="" person={null} onSignOut={signOut} band={<JourneyBand title="Campus ambassadors" />}>
        <Panel title="This account is not an ambassador yet" note="Sign in with the email you applied with. If you are new, apply and we will write to you." className="max-w-xl">
          <div className="mt-5 grid gap-2 sm:flex">
            <Link href="/ambassador/apply" className={primaryButton}>Apply now</Link>
            <button type="button" onClick={signOut} className={secondaryButton}>Use another account</button>
          </div>
          <Link href="/ambassador/application-status" className={`${textLink} mt-3`}>See my application</Link>
        </Panel>
      </PortalShell>
    );
  }

  return (
    <PortalShell
      area="Ambassadors"
      home="/ambassador/dashboard"
      links={links}
      active={page.key}
      person={me ? { name: me.full_name ?? "", pictureUrl: me.profile_image_url } : null}
      menu={[{ label: "Profile", href: "/ambassador/profile" }, { label: "Change password", href: "/ambassador/settings/security" }, { label: "Our website", href: "/" }]}
      onSignOut={signOut}
      band={<JourneyBand title={me ? page.title(me) : "Your portal"} subtitle={me ? page.subtitle : "Opening"} back={page.back} />}
    >
      {problem === "offline" ? (
        <Panel title="We could not reach the server" note="Check your connection, then try again.">
          <button type="button" onClick={() => { setProblem(null); void load(); }} className={`${primaryButton} mt-4`}>Try again</button>
        </Panel>
      ) : !value ? (
        <div role="status" aria-label="Loading" className="grid animate-pulse gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div className="h-96 rounded-[20px] bg-[#dfe7f2]" />
          <div className="h-60 rounded-[20px] bg-[#dfe7f2]" />
        </div>
      ) : (
        <Context.Provider value={value}>
          {(value.me.status ?? "active").toLowerCase() !== "active" && <div className="mb-4"><Say tone="wait">Your code is switched off, so nobody can book with it now. Write to us in Messages to switch it on.</Say></div>}
          {!value.peopleLoaded && <div className="mb-4"><Say tone="bad">We could not load the people who booked with your code. Open this page again in a moment.</Say></div>}
          {children}
        </Context.Provider>
      )}
    </PortalShell>
  );
}
