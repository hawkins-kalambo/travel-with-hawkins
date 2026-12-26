"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { Say, textLink } from "../_components/portal/look";
import OperatorAuthShell from "../_components/OperatorAuthShell";
import VerifyEmailStep from "../_components/VerifyEmailStep";

export default function OperatorLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [needsCode, setNeedsCode] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/operators/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const result = await response.json();

      if (result.code === "EMAIL_NOT_VERIFIED") {
        void fetch("/api/operators/resend-code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        }).catch(() => {});
        setNeedsCode(true);
        return;
      }

      if (!result.success) {
        setError(result.error || "We could not sign you in");
        setLoading(false);
        return;
      }

      window.location.assign("/operator");
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  if (needsCode) {
    return (
      <OperatorAuthShell title="One last step" subtitle="Confirm your email to open your portal">
        <VerifyEmailStep email={email.trim()} password={password} />
      </OperatorAuthShell>
    );
  }

  return (
    <OperatorAuthShell title="Operator portal" subtitle="For bus, taxi and car hire companies">
      <form onSubmit={handleSubmit} className={panel}>
        <h2 className={panelTitle}>Sign in</h2>
        <div className="mt-4 grid gap-4">
          <label>
            <span className={fieldLabel}>Email</span>
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldInput} />
          </label>
          <label>
            <span className={fieldLabel}>Password</span>
            <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldInput} />
          </label>
          {error && <Say tone="bad">{error}</Say>}
        </div>
        <button type="submit" disabled={loading} className={`${primaryButton} mt-5 w-full`}>{loading ? "Signing in" : "Sign in"}</button>
        <p className="mt-4 flex flex-wrap items-center gap-x-2 border-t border-[#e6ebf3] pt-3 text-[15px] text-slate-text">New here? <Link href="/operator/register" className={textLink}>Apply to join</Link></p>
      </form>
    </OperatorAuthShell>
  );
}
