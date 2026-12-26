"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { Say, textLink } from "@/app/components/portal/look";
import AmbassadorAuthShell from "../_components/AmbassadorAuthShell";

export default function AmbassadorLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      // Through our own server, so its limit on wrong passwords counts every try.
      const response = await fetch("/api/auth/ambassador-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        setError(result?.error || "That email or password is not right.");
        setLoading(false);
        return;
      }
      await authFetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ last_login: true }) }).catch(() => undefined);
      // A full page load, so the new session is read from its cookie.
      window.location.assign("/ambassador/dashboard");
    } catch {
      setError("We could not reach the server. Check your connection.");
      setLoading(false);
    }
  };

  return (
    <AmbassadorAuthShell title="Ambassador portal" subtitle="Share your code. Earn when people travel.">
      <form onSubmit={signIn} className={panel}>
        <h2 className={panelTitle}>Sign in</h2>
        <div className="mt-4 grid gap-4">
          <label><span className={fieldLabel}>Email</span><input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={fieldInput} /></label>
          <label><span className={fieldLabel}>Password</span><input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={fieldInput} /></label>
          {error && <Say tone="bad">{error}</Say>}
        </div>
        <button type="submit" disabled={loading} className={`${primaryButton} mt-5 w-full`}>{loading ? "Signing in" : "Sign in"}</button>
        <Link href="/ambassador/forgot-password" className={`${textLink} mt-2`}>I forgot my password</Link>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 border-t border-[#e6ebf3] pt-3 text-[15px] text-slate-text">New here? <Link href="/ambassador/apply" className={textLink}>Apply to be an ambassador</Link></p>
      </form>
    </AmbassadorAuthShell>
  );
}
