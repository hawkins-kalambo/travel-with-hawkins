"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { buttonPrimary } from "./ui";

// The conversation between an operator and the Travel with Hawkins team,
// shared by the operator portal and the admin's Operator messages page.

export type Subject = { kind: "route" | "vehicle" | "trip" | "booking"; id: string; label: string };
export type ThreadMessage = {
  id: string;
  senderKind: "operator" | "admin" | "system";
  senderName: string | null;
  body: string;
  subject: Subject | null;
  attachment: { name: string; type: string; url: string | null } | null;
  createdAt: string;
};

const SUBJECT_NAMES: Record<Subject["kind"], string> = { route: "Route", vehicle: "Bus", trip: "Trip", booking: "Booking" };
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_BYTES = 5 * 1024 * 1024;

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" });
}

function day(iso: string): string {
  const date = new Date(iso);
  const key = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Blantyre" });
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (key(date) === key(today)) return "Today";
  if (key(date) === key(yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Blantyre" });
}

function SubjectChip({ subject, onRemove }: { subject: Subject; onRemove?: () => void }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-700">
      <span className="font-semibold">{SUBJECT_NAMES[subject.kind]}:</span>
      <span className="truncate">{subject.label}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} className="ml-0.5 font-bold text-slate-500 hover:text-slate-900" aria-label="Remove what this message is about">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

function Attachment({ attachment, mine }: { attachment: NonNullable<ThreadMessage["attachment"]>; mine: boolean }) {
  if (!attachment.url) return <p className="mt-2 text-xs opacity-75">{attachment.name} (unavailable)</p>;
  if (attachment.type.startsWith("image/")) {
    return (
      <a href={attachment.url} target="_blank" rel="noreferrer" className="mt-2 block">
        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage */}
        <img src={attachment.url} alt={attachment.name} className="max-h-56 rounded-lg border border-black/10 object-cover" />
      </a>
    );
  }
  return (
    <a
      href={attachment.url}
      target="_blank"
      rel="noreferrer"
      className={`mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${mine ? "bg-white/15 text-white" : "bg-slate-100 text-navy"}`}
    >
      <span aria-hidden className="rounded bg-red-600 px-1 text-[10px] font-bold text-white">PDF</span>
      <span className="truncate">{attachment.name}</span>
    </a>
  );
}

export function MessageList({ messages, own, emptyText }: { messages: ThreadMessage[]; own: "operator" | "admin"; emptyText: string }) {
  const end = useRef<HTMLDivElement>(null);
  const last = messages.at(-1)?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [last]);

  if (messages.length === 0) {
    return <p className="px-2 py-10 text-center text-sm text-slate-500">{emptyText}</p>;
  }

  const days = messages.map((m) => day(m.createdAt));
  return (
    <ol className="space-y-3" aria-label="Messages">
      {messages.map((m, index) => {
        const thisDay = days[index];
        const showDay = index === 0 || thisDay !== days[index - 1];
        const divider = showDay && (
          <li aria-hidden className="py-1 text-center text-xs font-semibold text-slate-400">{thisDay}</li>
        );
        if (m.senderKind === "system") {
          return (
            <Fragment key={m.id}>
            {divider}
            <li className="mx-auto max-w-md rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center text-sm text-slate-700">
              {m.subject && <div className="mb-1"><SubjectChip subject={m.subject} /></div>}
              <p className="whitespace-pre-line">{m.body}</p>
              <p className="mt-1 text-[13px] text-slate-400">Update, {time(m.createdAt)}</p>
            </li>
            </Fragment>
          );
        }
        const mine = m.senderKind === own;
        return (
          <Fragment key={m.id}>
          {divider}
          <li className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 sm:max-w-[70%] ${mine ? "rounded-br-md bg-navy text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-900"}`}>
              {!mine && m.senderName && <p className="mb-0.5 text-xs font-semibold text-slate-500">{m.senderName}</p>}
              {m.subject && (
                <div className={`mb-1.5 ${mine ? "[&>span]:bg-white/15 [&>span]:text-white" : ""}`}>
                  <SubjectChip subject={m.subject} />
                </div>
              )}
              {m.body && <p className="whitespace-pre-line break-words text-[15px] leading-relaxed">{m.body}</p>}
              {m.attachment && <Attachment attachment={m.attachment} mine={mine} />}
              <p className={`mt-1 text-right text-[13px] ${mine ? "text-white/60" : "text-slate-400"}`}>{time(m.createdAt)}</p>
            </div>
          </li>
          </Fragment>
        );
      })}
      <div ref={end} />
    </ol>
  );
}

/** Message box with an optional "about" chip and a photo/PDF attachment. */
export function Composer({
  subject,
  onClearSubject,
  onSend,
  placeholder,
}: {
  subject: Subject | null;
  onClearSubject: () => void;
  onSend: (body: string, file: File | null, subject: Subject | null) => Promise<string | null>;
  placeholder: string;
}) {
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const pick = (chosen: File | null) => {
    setError("");
    if (chosen && chosen.size > MAX_BYTES) {
      setError("Attachments can be up to 5 MB.");
      return;
    }
    setFile(chosen);
  };

  const send = async () => {
    if (sending || (!body.trim() && !file)) return;
    setSending(true);
    setError("");
    const problem = await onSend(body.trim(), file, subject);
    setSending(false);
    if (problem) {
      setError(problem);
      return;
    }
    setBody("");
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    onClearSubject();
  };

  return (
    <div className="border-t border-slate-200 bg-white p-3 sm:p-4">
      {(subject || file) && (
        <div className="mb-2 flex flex-wrap gap-2">
          {subject && <SubjectChip subject={subject} onRemove={onClearSubject} />}
          {file && (
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-700">
              <span className="truncate">{file.name}</span>
              <button type="button" onClick={() => pick(null)} className="font-bold text-slate-500 hover:text-slate-900" aria-label="Remove attachment"><X size={16} aria-hidden="true" /></button>
            </span>
          )}
        </div>
      )}
      <div className="flex items-end gap-2">
        <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-lg text-slate-600 hover:border-navy/40"
          aria-label="Attach a photo or PDF"
          title="Attach a photo or PDF (up to 5 MB)"
        >
          <Paperclip size={20} aria-hidden="true" />
        </button>
        <label className="sr-only" htmlFor="message-body">Message</label>
        <textarea
          id="message-body"
          rows={1}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 1024px)").matches) {
              e.preventDefault();
              void send();
            }
          }}
          maxLength={4000}
          placeholder={placeholder}
          className="max-h-40 min-h-11 flex-1 resize-y rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
        />
        <button type="button" onClick={() => void send()} disabled={sending || (!body.trim() && !file)} className={buttonPrimary}>
          {sending ? "Sending…" : "Send"}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** Sends a message to `url` as JSON, or as a form when there's a file. Returns an error message or null. */
export async function sendMessage(
  fetcher: (url: string, init: RequestInit) => Promise<Response>,
  url: string,
  body: string,
  file: File | null,
  subject: Subject | null
): Promise<string | null> {
  try {
    let response: Response;
    if (file) {
      const form = new FormData();
      form.set("body", body);
      form.set("file", file);
      if (subject) form.set("subject", JSON.stringify(subject));
      response = await fetcher(url, { method: "POST", body: form });
    } else {
      response = await fetcher(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body, subject }) });
    }
    const result = (await response.json().catch(() => ({}))) as { success?: boolean; error?: string };
    return result.success ? null : result.error || "Couldn't send. Try again.";
  } catch {
    return "Couldn't reach the server. Check your connection.";
  }
}
