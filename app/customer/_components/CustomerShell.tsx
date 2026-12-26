"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Bus, MessageCircle, Search, Settings, UserCircle } from "lucide-react";
import { logout } from "@/lib/auth";
import type { CustomerProfile } from "@/lib/customerAuth";
import WebsiteChatWidget from "@/app/components/WebsiteChatWidget";
import JourneyBand from "@/app/components/booking/JourneyBand";
import PortalShell, { type PortalLink } from "@/app/components/portal/PortalShell";

type NavKey = "trips" | "messages" | "profile" | "settings";

export default function CustomerShell({
  active,
  profile,
  unreadCount = 0,
  title,
  subtitle,
  back,
  children,
}: {
  active: NavKey;
  profile: CustomerProfile | null;
  unreadCount?: number;
  title: string;
  subtitle?: ReactNode;
  back?: { href: string; label: string };
  children: ReactNode;
}) {
  const router = useRouter();
  const links: PortalLink[] = [
    { key: "trips", label: "My trips", href: "/customer/dashboard", icon: Bus },
    { key: "messages", label: "Messages", href: "/customer/messages", icon: MessageCircle, badge: unreadCount },
    { key: "book", label: "Book", href: "/trips", icon: Search },
    { key: "profile", label: "Profile", href: "/customer/profile", icon: UserCircle },
    { key: "settings", label: "Settings", href: "/customer/settings", icon: Settings },
  ];
  return (
    <>
      <PortalShell
        area="My account"
        home="/customer/dashboard"
        links={links}
        active={active}
        person={profile ? { name: profile.fullName, pictureUrl: profile.profilePictureUrl } : null}
        menu={[
          { label: "Profile", href: "/customer/profile" },
          { label: "Settings", href: "/customer/settings" },
        ]}
        onSignOut={() => void logout().then(() => router.push("/"))}
        band={<JourneyBand title={title} subtitle={subtitle} back={back} />}
      >
        {children}
      </PortalShell>
      {profile && active !== "messages" ? <WebsiteChatWidget aboveTabs knownContact={{ name: profile.fullName, phone: profile.phone, email: profile.email }} /> : null}
    </>
  );
}

/** Shown while a page's data loads, in the shape of what is coming. */
export function CustomerLoading({ active, title }: { active: NavKey; title: string }) {
  return (
    <CustomerShell active={active} profile={null} title={title} subtitle="Loading">
      <div role="status" aria-label="Loading" className="grid animate-pulse gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="h-80 rounded-[20px] bg-[#dfe7f2]" />
        <div className="h-48 rounded-[20px] bg-[#dfe7f2]" />
      </div>
    </CustomerShell>
  );
}

export function Notice({ tone, children }: { tone: "good" | "bad"; children: ReactNode }) {
  return (
    <p role={tone === "bad" ? "alert" : "status"} className={`mb-4 rounded-xl px-4 py-3 text-[15px] font-semibold ${tone === "bad" ? "bg-red-100 text-red-800" : "bg-[#e6f4ec] text-[#0f6b38]"}`}>
      {children}
    </p>
  );
}
