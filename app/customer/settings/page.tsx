"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getCurrentUser, logout } from "@/lib/auth";
import type { CustomerProfile } from "@/lib/customerAuth";
import CustomerShell, { CustomerLoading, Notice } from "@/app/customer/_components/CustomerShell";
import { panel, panelTitle, secondaryButton } from "@/app/components/booking/styles";

// Only settings that change something are shown. The others that used to be
// here (privacy, newsletter, two-step sign-in...) were stored but nothing read
// them; their saved values stay in the database.
export default function CustomerSettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [reminders, setReminders] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!(await getCurrentUser())) return router.push("/customer/login");
      const json = (url: string) => fetch(url).then((res) => (res.ok ? res.json() : null)).catch(() => null);
      const [settings, profileData] = await Promise.all([json("/api/customers/settings"), json("/api/customers/profile")]);
      if (cancelled) return;
      if (settings?.settings) setReminders(settings.settings.notifyTripReminder !== false);
      else setMessage({ tone: "bad", text: "We could not load your settings. Check your connection and open this page again." });
      if (profileData?.profile) setProfile(profileData.profile);
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const change = async (next: boolean) => {
    setReminders(next);
    setSaving(true);
    setMessage(null);
    const data = await fetch("/api/customers/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notifyTripReminder: next }) })
      .then((res) => res.json())
      .catch(() => null);
    setSaving(false);
    if (data?.success) return setMessage({ tone: "good", text: next ? "Trip reminders are on." : "Trip reminders are off." });
    setReminders(!next);
    setMessage({ tone: "bad", text: "That did not save. Check your connection and try again." });
  };

  if (loading) return <CustomerLoading active="settings" title="Settings" />;

  return (
    <CustomerShell active="settings" profile={profile} title="Settings" subtitle="Reminders and sign-in">
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <section className={panel}>
          <h2 className={panelTitle}>Reminders</h2>
          <label className="mt-3 flex min-h-14 cursor-pointer items-center justify-between gap-4">
            <span>
              <span className="block text-base font-bold leading-snug">Remind me before my trip</span>
              <span className="mt-0.5 block text-[15px] leading-snug text-slate-text">An SMS with the time and place, for trips you have paid for.</span>
            </span>
            <input type="checkbox" role="switch" checked={reminders ?? true} disabled={saving || reminders === null} onChange={(event) => void change(event.target.checked)} className="peer sr-only" />
            <span aria-hidden="true" className="relative h-8 w-14 flex-none rounded-full bg-[#b9c5d8] transition after:absolute after:left-1 after:top-1 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-navy peer-checked:after:translate-x-6 peer-focus-visible:ring-4 peer-focus-visible:ring-orange/50" />
          </label>
        </section>
        <section className={panel}>
          <h2 className={panelTitle}>Signing in</h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text [overflow-wrap:anywhere]">You sign in with {profile?.email || "your email"}.</p>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <Link href="/reset-password" className={secondaryButton}>Change password</Link>
            <button type="button" onClick={() => void logout().then(() => router.push("/"))} className={`${secondaryButton} !border-red-700 !text-red-700 hover:!bg-red-50`}>Sign out</button>
          </div>
        </section>
      </div>
    </CustomerShell>
  );
}
