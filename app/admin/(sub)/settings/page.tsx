"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { buttonPrimary, buttonSecondary, Card, inputClass, labelClass, Notice, Pill } from "@/app/operator/_components/portal/ui";

// One Settings page (overhaul plan, phase 5). Each section saves on its own
// and says who changed it last. Only settings the system actually uses can be
// changed here; services set up outside the app (SMS, email, payments, AI
// keys) show whether they're connected, never their keys.

type LastChange = { by: string | null; at: string } | null;
type Status = {
  lastChanged: { fees: LastChange; services: LastChange };
  services: { sms: boolean; smsSandbox: boolean; adminAlertPhone: string | null; email: boolean; payments: boolean; whatsapp: boolean; aiProviders: string[] };
  ai: { configured: boolean; services: { provider: string; model: string; ok: boolean; status: number | string; ms: number; message?: string }[] } | null;
};
type Flag = { key: string; enabled: boolean };

// Only the switches the booking system checks. The other flags in the
// database are connected to nothing and are left out.
const SERVICE_SWITCHES: { key: string; label: string; help: string }[] = [
  { key: "public_intercity_enabled", label: "Bus tickets", help: "Town-to-town bus bookings for everyone." },
  { key: "student_booking_enabled", label: "Student campus trips", help: "Trips to and from universities." },
  { key: "taxi_enabled", label: "Airport & taxi", help: "Airport pickups and taxi trips." },
  { key: "car_hire_enabled", label: "Car hire", help: "Self-drive and chauffeured car hire." },
];

function when(change: LastChange): string | null {
  if (!change) return null;
  const date = new Date(change.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" });
  return `Last changed by ${change.by ?? "an admin"}, ${date}`;
}

function Section({ id, title, subtitle, children, footer }: { id: string; title: string; subtitle?: string; children: ReactNode; footer?: string | null }) {
  return (
    <section id={id} className="scroll-mt-6">
      <Card title={title}>
        {subtitle && <p className="-mt-2 mb-4 text-sm text-slate-600">{subtitle}</p>}
        {children}
        {footer && <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">{footer}</p>}
      </Card>
    </section>
  );
}

function Connected({ label, ok, detail }: { label: string; ok: boolean; detail?: string | null }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
      <span className="text-sm text-slate-800">{label}</span>
      <span className="flex items-center gap-2">
        {detail && <span className="text-xs text-slate-500">{detail}</span>}
        <Pill tone={ok ? "green" : "red"}>{ok ? "Connected" : "Not set up"}</Pill>
      </span>
    </li>
  );
}

function LinkRow({ href, label, help }: { href: string; label: string; help: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center justify-between gap-3 py-2.5 hover:text-navy">
        <span>
          <span className="block text-sm font-semibold text-slate-900">{label}</span>
          <span className="block text-xs text-slate-500">{help}</span>
        </span>
        <span aria-hidden className="text-slate-400">→</span>
      </Link>
    </li>
  );
}

function FeesSection({ footer, onSaved }: { footer: string | null; onSaved: () => void }) {
  const [values, setValues] = useState<{ bookingFee: string; maxSeats: string; usdExchangeRate: string } | null>(null);
  const [saved, setSaved] = useState<typeof values>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const id = window.setTimeout(async () => {
      const result = await (await authFetch("/api/settings")).json().catch(() => ({}));
      const s = (result?.settings ?? {}) as Record<string, unknown>;
      const loaded = {
        bookingFee: String(s.booking_fee ?? s.bookingFee ?? ""),
        maxSeats: String(s.max_seats ?? s.maxSeats ?? ""),
        usdExchangeRate: s.usd_exchange_rate ? String(s.usd_exchange_rate) : "",
      };
      setValues(loaded);
      setSaved(loaded);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const changed = values && saved && JSON.stringify(values) !== JSON.stringify(saved);
  const save = async () => {
    if (!values) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await authFetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
      const result = await response.json().catch(() => ({}));
      if (result.success) {
        setSaved(values);
        setNotice({ tone: "success", text: "Saved. New bookings use these straight away." });
        onSaved();
      } else setNotice({ tone: "error", text: result.error || "Couldn't save" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section id="fees" title="Fees and booking rules" subtitle="Used for every new booking." footer={footer}>
      {!values ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="booking-fee">Booking fee (MWK)</label>
              <input id="booking-fee" className={inputClass} inputMode="numeric" value={values.bookingFee} onChange={(e) => setValues({ ...values, bookingFee: e.target.value })} />
              <p className="mt-1 text-xs text-slate-500">Paid online to confirm a booking.</p>
            </div>
            <div>
              <label className={labelClass} htmlFor="max-seats">Most seats in one booking</label>
              <input id="max-seats" className={inputClass} inputMode="numeric" value={values.maxSeats} onChange={(e) => setValues({ ...values, maxSeats: e.target.value })} />
              <p className="mt-1 text-xs text-slate-500">Also the seat count for trips without a bus assigned.</p>
            </div>
            <div>
              <label className={labelClass} htmlFor="usd-rate">US dollar rate (MWK per US$1)</label>
              <input id="usd-rate" className={inputClass} inputMode="decimal" value={values.usdExchangeRate} onChange={(e) => setValues({ ...values, usdExchangeRate: e.target.value })} placeholder="e.g. 1750" />
              <p className="mt-1 text-xs text-slate-500">Shows dollar prices to visitors.</p>
            </div>
          </div>
          {notice && <div className="mt-4"><Notice tone={notice.tone}>{notice.text}</Notice></div>}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => void save()} disabled={busy || !changed} className={buttonPrimary}>{busy ? "Saving…" : "Save"}</button>
            {changed && <button type="button" onClick={() => setValues(saved)} className={buttonSecondary}>Undo changes</button>}
          </div>
        </>
      )}
    </Section>
  );
}

function ServicesSection({ footer, onSaved }: { footer: string | null; onSaved: () => void }) {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const result = await (await authFetch("/api/admin/feature-flags")).json().catch(() => ({}));
    if (result.success) setFlags(result.flags);
    else setError(result.error || "Couldn't load services");
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const toggle = async (key: string, label: string, enabled: boolean) => {
    if (!enabled && !window.confirm(`Turn off ${label}? Customers can't make new ${label.toLowerCase()} bookings until it's back on. Existing bookings aren't affected.`)) return;
    setBusy(key);
    setError("");
    try {
      const response = await authFetch("/api/admin/feature-flags", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, enabled }) });
      const result = await response.json().catch(() => ({}));
      if (!result.success) setError(result.error || "Couldn't save");
      await load();
      onSaved();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section id="services" title="Services" subtitle="Switch a service off to stop new bookings of that kind at once, for example during a strike or a fuel shortage." footer={footer}>
      {error && <div className="mb-3"><Notice tone="error">{error}</Notice></div>}
      {!flags ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {SERVICE_SWITCHES.map((s) => {
            const on = flags.find((f) => f.key === s.key)?.enabled ?? false;
            return (
              <li key={s.key} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <span>
                  <span className="block text-sm font-semibold text-slate-900">{s.label}</span>
                  <span className="block text-xs text-slate-500">{s.help}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={s.label}
                  disabled={busy !== null}
                  onClick={() => void toggle(s.key, s.label, !on)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-60 ${on ? "bg-green-600" : "bg-slate-300"}`}
                >
                  <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function AiSection({ status }: { status: Status | null }) {
  const [check, setCheck] = useState<Status["ai"]>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const result = await (await authFetch("/api/admin/settings-status?ai=1")).json().catch(() => ({}));
    setCheck(result.ai ?? { configured: false, services: [] });
    setBusy(false);
  };
  const names: Record<string, string> = { gemini: "Google Gemini", groq: "Groq (backup)", compatible: "Backup AI" };
  return (
    <Section id="ai" title="AI assistant" subtitle="Answers customers on the website chat and WhatsApp. Gemini answers first; Groq takes over if it can't.">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-slate-700">Set up: {status ? status.services.aiProviders.join(", ") || "none" : "…"}</span>
        <button type="button" onClick={() => void run()} disabled={busy} className={buttonSecondary}>{busy ? "Checking…" : "Check it's answering"}</button>
      </div>
      {check && (
        <ul className="mt-3 divide-y divide-slate-100">
          {check.services.length === 0 && <li className="py-2 text-sm text-red-700">No AI service is set up.</li>}
          {check.services.map((s) => (
            <li key={s.provider} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="text-sm text-slate-800">{names[s.provider] ?? s.provider} <span className="text-xs text-slate-500">({s.model})</span></span>
              <span className="flex items-center gap-2">
                <span className="text-xs text-slate-500">{s.ok ? `${(s.ms / 1000).toFixed(1)} s` : s.message || String(s.status)}</span>
                <Pill tone={s.ok ? "green" : "red"}>{s.ok ? "Answering" : "Not answering"}</Pill>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
        <LinkRow href="/admin/business-configuration/ai-knowledge" label="Approved answers" help="What the assistant may say about fares, routes and policies." />
        <LinkRow href="/admin/business-configuration/ai-activity" label="Activity" help="Recent questions and how the assistant answered." />
      </ul>
    </Section>
  );
}

/** Admin: one Settings page. */
export default function SettingsPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [role, setRole] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    const result = await (await authFetch("/api/admin/settings-status")).json().catch(() => ({}));
    if (result.success) setStatus(result);
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadStatus();
      void authFetch("/api/profile")
        .then((r) => r.json() as Promise<{ profile?: { role?: string } }>)
        .then((b) => setRole(b.profile?.role ?? null))
        .catch(() => undefined);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadStatus]);

  const s = status?.services;
  const sections = [
    ["fees", "Fees"], ["services", "Services"], ["notifications", "Notifications"], ["payments", "Payments"],
    ["ai", "AI assistant"], ["places", "Places and routes"], ["ambassadors", "Ambassadors"], ["team", "Team"],
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-600">Everything that controls how bookings work, in one place. Each section saves on its own.</p>
        <nav aria-label="Settings sections" className="mt-4 flex flex-wrap gap-2">
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-navy/40 hover:text-navy">{label}</a>
          ))}
        </nav>
      </div>

      <FeesSection footer={when(status?.lastChanged.fees ?? null)} onSaved={() => void loadStatus()} />
      <ServicesSection footer={when(status?.lastChanged.services ?? null)} onSaved={() => void loadStatus()} />

      <Section id="notifications" title="Notifications" subtitle="Sent automatically. The services and the admin alert phone are set in Vercel, under Environment Variables.">
        <ul className="divide-y divide-slate-100">
          <Connected label="SMS (Africa's Talking)" ok={Boolean(s?.sms)} detail={s?.smsSandbox ? "test mode: messages aren't delivered" : null} />
          <Connected label="Admin alert phone" ok={Boolean(s?.adminAlertPhone)} detail={s?.adminAlertPhone} />
          <Connected label="Email (Resend)" ok={Boolean(s?.email)} />
          <Connected label="WhatsApp bot" ok={Boolean(s?.whatsapp)} />
        </ul>
        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">What goes out</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Customers: booking confirmation SMS, receipts by email and WhatsApp, trip updates.</li>
            <li>Admin alert phone: each new booking, a customer asking for a person on chat or WhatsApp, and operator messages when no one has the admin open.</li>
            <li>Operators: emails for decisions on their routes and account, and an SMS when you message them while they&apos;re away.</li>
          </ul>
        </div>
      </Section>

      <Section id="payments" title="Payments" subtitle="Customers pay the booking fee online with Airtel Money, TNM Mpamba or card.">
        <ul className="divide-y divide-slate-100">
          <Connected label="PayChangu" ok={Boolean(s?.payments)} />
        </ul>
        <p className="mt-3 text-xs text-slate-500">The PayChangu keys are kept in Vercel and are never shown here.</p>
      </Section>

      <AiSection status={status} />

      <Section id="places" title="Places and routes">
        <ul className="divide-y divide-slate-100">
          <LinkRow href="/admin/route-reviews" label="Route reviews" help="Routes and fare changes sent by operators." />
          <LinkRow href="/admin/business-configuration/routes-and-fares" label="Travel with Hawkins routes and route requests" help="Your own routes, and routes customers have asked for." />
          <LinkRow href="/admin/business-configuration/universities" label="Universities and pickup points" help="Campuses for student trips and where students board." />
        </ul>
      </Section>

      <Section id="ambassadors" title="Ambassadors">
        <ul className="divide-y divide-slate-100">
          <LinkRow href="/admin/commission-rates" label="Ambassador pay" help="What each trip pays, bookings to check, and pay days." />
          <LinkRow href="/admin/applications" label="Applications" help="Students applying to be ambassadors." />
        </ul>
      </Section>

      <Section id="team" title="Team and roles">
        {role === "super_admin" ? (
          <ul className="divide-y divide-slate-100">
            <LinkRow href="/admin/users" label="Admin accounts" help="Who can open the admin, and what each person may do." />
          </ul>
        ) : (
          <p className="text-sm text-slate-600">Only a super admin can add or change admin accounts.</p>
        )}
      </Section>
    </div>
  );
}
