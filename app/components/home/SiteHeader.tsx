"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconMenu, IconUser, IconWhatsApp, IconX } from "../Icon";
import { whatsappUrl } from "../WhatsAppButton";
import { authFetch, getCurrentSession } from "@/lib/auth";
import { isActiveLink } from "@/lib/publicNav";

type NavLink = {
  label: string;
  href: string;
  // Paths that mark this link as the current page (see isActiveLink).
  match: string[];
};

const SERVICE_LINKS: NavLink[] = [
  { label: "Bus tickets", href: "/trips", match: ["/trips", "/book", "/routes"] },
  { label: "Car hire", href: "/car-hire", match: ["/car-hire"] },
  { label: "Airport & taxi", href: "/airport-taxi", match: ["/airport-taxi", "/visit-malawi"] },
  { label: "Tours", href: "/tours", match: ["/tours"] },
];

const focusRing = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/30";

export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname() ?? "/";

  // A signed-in customer sees their first name instead of "Sign in". This
  // checks the real customer_profiles record via the API rather than
  // user_metadata.role, which Google sign-ups never get.
  const [customerFirstName, setCustomerFirstName] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const session = await getCurrentSession();
        if (cancelled || !session) return;
        try {
          const res = await authFetch("/api/customers/profile");
          if (cancelled || !res.ok) return;
          const data = await res.json();
          const fullName = typeof data?.profile?.fullName === "string" ? data.profile.fullName : "";
          if (!fullName) return;
          setCustomerFirstName(fullName.split(" ")[0] || "Account");
        } catch {
          // Not a customer account, or the request failed: keep "Sign in".
        }
      })();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Guests find a booking by reference on /payment; account holders get
  // their dashboard.
  const bookingsLink: NavLink = customerFirstName
    ? { label: "My bookings", href: "/customer/dashboard", match: ["/customer"] }
    : { label: "My bookings", href: "/payment", match: ["/payment"] };
  const navLinks = [...SERVICE_LINKS, bookingsLink];
  const accountHref = customerFirstName ? "/customer/dashboard" : "/customer/login";

  return (
    <header className="sticky top-0 z-50 border-b border-border-light bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
        <Link href="/" className={`flex shrink-0 items-center gap-2.5 rounded-lg ${focusRing}`}>
          <Image src="/logo.png" width={40} height={40} className="h-9 w-9 object-contain" alt="Travel With Hawkins logo" />
          <span className="leading-tight">
            <span className="block text-[17px] font-extrabold text-navy">Travel</span>
            <span className="block text-xs font-semibold text-slate-text">with Hawkins</span>
          </span>
        </Link>

        <nav aria-label="Main" className="mr-auto ml-6 hidden items-center gap-1 lg:flex">
          {navLinks.map((link) => {
            const active = isActiveLink(pathname, link.match);
            return (
              <Link
                key={link.label}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-11 items-center px-3 text-[15px] font-semibold transition ${focusRing} ${
                  active ? "text-navy shadow-[inset_0_-3px_0_var(--orange)]" : "rounded-lg text-slate-800 hover:text-orange-text"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-navy transition hover:bg-orange-soft ${focusRing}`}
          >
            <IconWhatsApp className="h-5 w-5 text-[#168c4b]" />
            Help
          </a>
          <Link
            href={accountHref}
            className={`hidden h-11 items-center gap-1.5 rounded-[10px] border-2 border-navy px-4 text-sm font-extrabold text-navy transition hover:bg-orange-soft lg:inline-flex ${focusRing}`}
          >
            {customerFirstName ? (
              <>
                <IconUser className="h-4 w-4" />
                {customerFirstName}
              </>
            ) : (
              "Sign in"
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className={`grid h-11 w-11 place-items-center rounded-lg text-navy transition hover:bg-orange-soft lg:hidden ${focusRing}`}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="site-menu"
          >
            {menuOpen ? <IconX className="h-6 w-6" /> : <IconMenu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav id="site-menu" aria-label="Main" className="border-t border-border-light bg-white px-4 pb-4 pt-2 lg:hidden">
          {navLinks.map((link) => {
            const active = isActiveLink(pathname, link.match);
            return (
              <Link
                key={link.label}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-12 items-center rounded-lg px-3 text-base font-semibold ${focusRing} ${
                  active ? "bg-orange-soft text-navy" : "text-slate-800 hover:bg-orange-soft"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          <Link
            href={accountHref}
            onClick={() => setMenuOpen(false)}
            className={`mt-3 flex h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-navy text-base font-extrabold text-navy ${focusRing}`}
          >
            {customerFirstName ? (
              <>
                <IconUser className="h-4 w-4" />
                {customerFirstName}
              </>
            ) : (
              "Sign in"
            )}
          </Link>
        </nav>
      )}
    </header>
  );
}
