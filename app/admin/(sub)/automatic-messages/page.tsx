"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { buttonPrimary, buttonSecondary, Card, Notice, PageHeading, Pill } from "@/app/operator/_components/portal/ui";

type MessageType = {
  kind: string;
  enabled: boolean;
  tested: boolean;
  channel: "sms" | "email";
  to: "traveller" | "operator";
  title: string;
  when: string;
  example: string | null;
  exampleSubject: string | null;
  exampleHtml: string | null;
};
type Message = {
  id: string;
  title: string;
  channel: string;
  bookingId: string | null;
  operatorName: string | null;
  recipient: string | null;
  body: string | null;
  status: "queued" | "sending" | "sent" | "failed" | "skipped";
  reason: string | null;
  attempts: number;
  isTest: boolean;
  createdAt: string;
  sentAt: string | null;
  canRetry: boolean;
};
type Data = {
  types: MessageType[];
  messages: Message[];
  testTo: { phone: string | null; email: string | null };
  missingContacts: { id: string; name: string; missing: string[] }[];
};

const FILTERS = [
  { value: "", label: "All" },
  { value: "sent", label: "Sent" },
  { value: "waiting", label: "Waiting" },
  { value: "failed", label: "Failed" },
  { value: "skipped", label: "Not sent" },
];
const STATUS = {
  queued: { label: "Waiting", tone: "blue" },
  sending: { label: "Sending", tone: "blue" },
  sent: { label: "Sent", tone: "green" },
  failed: { label: "Failed", tone: "red" },
  skipped: { label: "Not sent", tone: "grey" },
} as const;

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" });

function TypeCard({ type, testTo, onChanged, onError }: { type: MessageType; testTo: string | null; onChanged: (message: string) => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState<"test" | "switch" | null>(null);
  const [open, setOpen] = useState(false);

  const call = async (kind: "test" | "switch", init: { method: string; body: unknown }, done: string) => {
    setBusy(kind);
    try {
      const response = await authFetch("/api/admin/automatic-messages", { method: init.method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) });
      const result = await response.json();
      if (result.success) onChanged(done);
      else onError(result.error || "That didn't work. Try again.");
    } catch {
      onError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const test = () => call("test", { method: "POST", body: { action: "test", kind: type.kind } }, `Test sent to ${testTo}. Check that it arrived, then switch it on.`);
  const flip = () => {
    if (!type.enabled && !window.confirm(`Switch on "${type.title}"? It will go to real ${type.to === "traveller" ? "travellers" : "bus companies"}.`)) return;
    void call("switch", { method: "PATCH", body: { kind: type.kind, enabled: !type.enabled } }, `"${type.title}" is ${type.enabled ? "off" : "on"}.`);
  };

  return (
    <li className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-slate-900">{type.title}</h3>
          <p className="mt-1 text-sm text-slate-600">{type.when}.</p>
        </div>
        <Pill tone={type.enabled ? "green" : "grey"}>{type.enabled ? "On" : "Off"}</Pill>
      </div>

      {type.example ? (
        <p className="mt-4 max-w-md rounded-2xl [overflow-wrap:anywhere] rounded-bl-md bg-slate-100 px-4 py-3 text-sm leading-relaxed text-slate-900">{type.example}</p>
      ) : (
        <div className="mt-4">
          <button type="button" className="min-h-11 text-left text-sm font-semibold text-navy underline underline-offset-4" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide the example email" : "See an example email"}
          </button>
          {open && (
            <div className="mt-2 overflow-hidden rounded-xl border border-slate-200">
              <p className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-900">{type.exampleSubject}</p>
              <iframe title={`Example: ${type.title}`} sandbox="" srcDoc={type.exampleHtml ?? ""} className="h-[26rem] w-full bg-white" />
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={buttonSecondary} disabled={busy !== null || !testTo} onClick={() => void test()}>
          {busy === "test" ? "Sending…" : "Send me a test"}
        </button>
        <button type="button" className={type.enabled ? buttonSecondary : buttonPrimary} disabled={busy !== null || (!type.enabled && !type.tested)} onClick={flip}>
          {busy === "switch" ? "Saving…" : type.enabled ? "Switch off" : "Switch on"}
        </button>
        {!type.enabled && !type.tested && <p className="text-sm text-slate-600">Send yourself a test first.</p>}
      </div>
    </li>
  );
}

export default function AutomaticMessagesPage() {
  const [data, setData] = useState<Data | null>(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [retrying, setRetrying] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await authFetch(`/api/admin/automatic-messages${filter ? `?status=${filter}` : ""}`);
      const result = await response.json();
      if (result.success) setData(result);
      else setError(result.error || "Couldn't load the messages");
    } catch {
      setError("Couldn't reach the server. Try again.");
    }
  }, [filter]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const changed = (message: string) => {
    setError("");
    setSuccess(message);
    void load();
  };
  const failed = (message: string) => {
    setSuccess("");
    setError(message);
    void load();
  };

  const retry = async (id: string) => {
    setRetrying(id);
    try {
      const response = await authFetch("/api/admin/automatic-messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "retry", id }) });
      const result = await response.json();
      if (result.success) changed("It will be sent again within 5 minutes.");
      else failed(result.error || "Couldn't retry");
    } catch {
      failed("Couldn't reach the server. Try again.");
    } finally {
      setRetrying(null);
    }
  };

  const groups = [
    { to: "traveller", title: "To travellers", note: "Only for bus bookings with the booking fee paid." },
    { to: "operator", title: "To bus companies", note: "To the contact phone and email on the company's page." },
  ];

  return (
    <div className="space-y-6">
      <PageHeading title="Automatic messages" subtitle="Trip reminders for travellers and booking alerts for bus companies. Each one has its own switch." />

      <div aria-live="polite" className="space-y-3">
        {error && <Notice tone="error">{error}</Notice>}
        {success && <Notice tone="success">{success}</Notice>}
      </div>

      {!data && !error && <p className="text-sm text-slate-600">Loading…</p>}

      {data && (
        <>
          {data.missingContacts.length > 0 && (
            <Notice tone="info">
              No alerts can reach:{" "}
              {data.missingContacts.map((o, i) => (
                <span key={o.id}>
                  {i > 0 && "; "}
                  <Link href={`/admin/operators/${o.id}`} className="font-semibold underline underline-offset-2">{o.name}</Link> (no {o.missing.join(" or ")})
                </span>
              ))}
              .
            </Notice>
          )}

          {groups.map((group) => (
            <section key={group.to} aria-labelledby={`group-${group.to}`}>
              <h2 id={`group-${group.to}`} className="text-lg font-bold text-slate-900">{group.title}</h2>
              <p className="mb-3 mt-0.5 text-sm text-slate-600">{group.note}</p>
              <ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                {data.types.filter((t) => t.to === group.to).map((t) => (
                  <TypeCard key={t.kind} type={t} testTo={t.channel === "sms" ? data.testTo.phone : data.testTo.email} onChanged={changed} onError={failed} />
                ))}
              </ul>
            </section>
          ))}

          <Card title="Message list">
            <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Show">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={filter === f.value}
                  onClick={() => setFilter(f.value)}
                  className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition ${filter === f.value ? "bg-navy text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {data.messages.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-600">{filter ? "None here." : "Nothing sent yet. Send yourself a test to start."}</p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {data.messages.map((m) => (
                  <li key={m.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Pill>
                      {m.isTest && <Pill tone="orange">Test</Pill>}
                      <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                      <p className="text-sm text-slate-600 sm:ml-auto">{when(m.sentAt ?? m.createdAt)}</p>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {[m.operatorName, m.bookingId, m.recipient].filter(Boolean).join(" · ") || "No recipient"}
                    </p>
                    {m.body && <p className="mt-2 text-sm [overflow-wrap:anywhere] text-slate-900">{m.body}</p>}
                    {m.reason && (
                      <p className={`mt-2 text-sm ${m.status === "failed" ? "text-red-700" : "text-slate-600"}`}>
                        {m.reason}
                        {m.status === "queued" ? `. Tried ${m.attempts} of 3 times.` : "."}
                      </p>
                    )}
                    {m.canRetry && (
                      <button type="button" className={`${buttonSecondary} mt-3`} disabled={retrying !== null} onClick={() => void retry(m.id)}>
                        {retrying === m.id ? "Saving…" : "Send again"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
