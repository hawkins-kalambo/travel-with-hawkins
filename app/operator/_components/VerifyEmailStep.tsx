"use client";

import { FormEvent, useEffect, useState } from "react";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { Say, textLink } from "./portal/look";

const RESEND_WAIT_SECONDS = 30;

/** Enter the emailed code, then sign in with the password already typed. */
export default function VerifyEmailStep({ email, password }: { email: string; password: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wait, setWait] = useState(RESEND_WAIT_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const post = async (url: string, body: Record<string, string>) => {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await response.json()) as { success?: boolean; error?: string; message?: string };
  };

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await post("/api/operators/verify-email", { email, code });
      if (!result.success) {
        setError(result.error || "That code didn't work. Please try again.");
        setBusy(false);
        return;
      }
      const login = await post("/api/operators/login", { email, password });
      window.location.assign(login.success ? "/operator" : "/operator/login");
    } catch {
      setError("We could not reach the server. Check your connection.");
      setBusy(false);
    }
  };

  const resend = async () => {
    setError("");
    setNotice("");
    setWait(RESEND_WAIT_SECONDS);
    try {
      const result = await post("/api/operators/resend-code", { email });
      if (result.success) setNotice(result.message || "We've sent a new code.");
      else setError(result.error || "Couldn't send a new code. Please try again.");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  };

  return (
    <form onSubmit={verify} className={panel}>
      <h2 className={panelTitle}>Enter the code from your email</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">
        We sent a code with 6 numbers to <span className="font-bold text-navy-midnight [overflow-wrap:anywhere]">{email}</span>. It works for 10 minutes. If you don&apos;t see it, look in spam.
      </p>
      <label className="mt-4 block">
        <span className={fieldLabel}>Code</span>
        <input
          className={`${fieldInput} !text-2xl font-extrabold tracking-[0.3em]`}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        />
      </label>
      {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
      {notice && <div className="mt-4"><Say tone="good">{notice}</Say></div>}
      <button type="submit" disabled={busy || code.length !== 6} className={`${primaryButton} mt-4 w-full`}>{busy ? "Checking" : "Confirm my email"}</button>
      <button type="button" onClick={resend} disabled={wait > 0} className={`${textLink} mt-2`}>{wait > 0 ? `Send a new code in ${wait} seconds` : "Send a new code"}</button>
    </form>
  );
}
