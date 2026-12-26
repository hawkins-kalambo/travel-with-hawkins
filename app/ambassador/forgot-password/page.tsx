"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { supabase } from "@/lib/auth";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { Say, textLink } from "@/app/components/portal/look";
import AmbassadorAuthShell from "../_components/AmbassadorAuthShell";

export default function AmbassadorForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const ask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSent(false);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.travelwithhawkins.com";
    const { error: refused } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${appUrl.replace(/\/$/, "")}/reset-password` });
    if (refused) setError(refused.message || "We could not send the email. Try again.");
    else setSent(true);
    setLoading(false);
  };

  return (
    <AmbassadorAuthShell title="New password" subtitle="We send a link to your email">
      <form onSubmit={ask} className={panel}>
        <h2 className={panelTitle}>Which email do you sign in with?</h2>
        <label className="mt-4 block"><span className={fieldLabel}>Email</span><input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={fieldInput} /></label>
        {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
        {sent && <div className="mt-4"><Say tone="good">If this email has an account, a link is on its way. Look in your spam folder too.</Say></div>}
        <button type="submit" disabled={loading} className={`${primaryButton} mt-5 w-full`}>{loading ? "Sending" : "Send me the link"}</button>
        <Link href="/ambassador/login" className={`${textLink} mt-2`}>Back to sign in</Link>
      </form>
    </AmbassadorAuthShell>
  );
}
