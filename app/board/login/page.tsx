"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { BarChart3, CalendarDays, CheckSquare, MessageSquareText } from "lucide-react";
import JourneyBand from "@/app/components/booking/JourneyBand";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { BoardNotice } from "../_components/pieces";

const INSIDE = [
  { icon: BarChart3, title: "The numbers", note: "How the business is doing each month" },
  { icon: MessageSquareText, title: "Advice", note: "What you suggest, and what the team did" },
  { icon: CheckSquare, title: "Votes", note: "Big questions the founders ask you" },
  { icon: CalendarDays, title: "Meetings", note: "Days, agendas and papers" },
];

export default function BoardLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const post = async (body: Record<string, string>) => {
    setBusy(true);
    setError("");
    const res = await fetch("/api/board/sign-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (data?.success) return true;
    setError(String(data?.error ?? "We could not reach the server. Check your connection."));
    return false;
  };
  const askForCode = async () => {
    if (await post({ email })) {
      setCode("");
      setSent(true);
    }
  };
  const enter = async () => {
    if (await post({ email, code })) router.push("/board");
  };

  return (
    <div className="min-h-screen bg-off-white text-navy-midnight">
      <header className="border-b border-border-light bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2.5 px-4 sm:px-8 lg:h-[72px]">
          <Image src="/logo.png" width={40} height={40} className="h-9 w-9 object-contain" alt="" />
          <span className="leading-tight"><span className="block text-base font-extrabold text-navy">Board of Advisors</span><span className="block text-[13px] text-slate-text">Travel with Hawkins</span></span>
        </div>
      </header>
      <JourneyBand title="Welcome to the board" subtitle="For the people who advise Travel with Hawkins" />
      <main className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 pt-4 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-6 lg:pt-8">
        <form
          className={`${panel} h-fit`}
          onSubmit={(event) => {
            event.preventDefault();
            void (sent ? enter() : askForCode());
          }}
        >
          <h2 className={panelTitle}>{sent ? "Enter the code from your email" : "Sign in"}</h2>
          {sent ? (
            <>
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text [overflow-wrap:anywhere]">If {email.trim()} is on the board, a code with 6 numbers is on its way. It works for 10 minutes.</p>
              <label htmlFor="code" className={`${fieldLabel} mt-4`}>Code</label>
              <input id="code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7} value={code} onChange={(event) => setCode(event.target.value.replace(/[^\d ]/g, ""))} className={`${fieldInput} !text-2xl font-extrabold tracking-[0.3em]`} />
            </>
          ) : (
            <>
              <label htmlFor="email" className={`${fieldLabel} mt-4`}>Your email</label>
              <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={fieldInput} />
            </>
          )}
          {error && <div className="mt-4"><BoardNotice tone="bad">{error}</BoardNotice></div>}
          <button type="submit" disabled={busy || (sent ? code.replace(/\s/g, "").length !== 6 : !email.includes("@"))} className={`${primaryButton} mt-4 w-full`}>{busy ? "One moment" : sent ? "Sign in" : "Send me a sign-in code"}</button>
          {sent ? (
            <div className="mt-2 flex flex-wrap justify-between gap-x-6">
              <button type="button" disabled={busy} onClick={() => void askForCode()} className="min-h-11 text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">Send a new code</button>
              <button type="button" onClick={() => { setSent(false); setError(""); }} className="min-h-11 text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">Use another email</button>
            </div>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-slate-text">There is no password to remember. Use the email address that received your invitation.</p>
          )}
        </form>
        <section className={`${panel} h-fit`}>
          <h2 className={panelTitle}>What you find inside</h2>
          <ul className="mt-3 grid gap-3.5">
            {INSIDE.map(({ icon: Icon, title, note }) => (
              <li key={title} className="flex items-center gap-3">
                <span aria-hidden="true" className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-[#e4ecf7] text-navy"><Icon size={21} /></span>
                <div><p className="text-base font-bold leading-snug">{title}</p><p className="text-[15px] leading-snug text-slate-text">{note}</p></div>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
