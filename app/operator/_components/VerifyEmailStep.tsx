"use client";

import { FormEvent, useEffect, useState } from "react";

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
      setError("Network error. Please check your connection and try again.");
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
      setError("Network error. Please check your connection and try again.");
    }
  };

  return (
    <form onSubmit={verify} className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-[0.25em] text-navy">Check your email</p>
      <h2 className="mt-2 text-2xl font-black text-slate-900">Enter your code</h2>
      <p className="mt-3 text-sm text-slate-600">
        We sent a 6-digit code to <span className="break-all font-semibold text-slate-900">{email}</span>. It works for 10 minutes. If you can&apos;t find it, look in spam.
      </p>

      {error && <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-2xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</p>}

      <label className="mt-5 block text-sm font-semibold text-slate-700">
        <span className="mb-1 block">Code</span>
        <input
          className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-center text-2xl font-black tracking-[0.4em] outline-none transition focus:border-navy focus:ring-4 focus:ring-navy/10"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        />
      </label>

      <button
        type="submit"
        disabled={busy || code.length !== 6}
        className="mt-5 min-h-12 w-full rounded-2xl bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy-midnight disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Checking…" : "Confirm email"}
      </button>
      <button
        type="button"
        onClick={resend}
        disabled={wait > 0}
        className="mt-3 min-h-11 w-full text-sm font-semibold text-navy disabled:text-slate-500"
      >
        {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
      </button>
    </form>
  );
}
