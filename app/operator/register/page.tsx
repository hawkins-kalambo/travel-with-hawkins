"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { Say, textLink } from "../_components/portal/look";
import OperatorAuthShell from "../_components/OperatorAuthShell";
import VerifyEmailStep from "../_components/VerifyEmailStep";

const STEPS = ["Apply", "Email", "We check", "Start"] as const;

export default function OperatorRegisterPage() {
  const [legalName, setLegalName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [isIndividual, setIsIndividual] = useState(false);
  const [ownerFullName, setOwnerFullName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [ownerConfirmPassword, setOwnerConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/operators/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          legalName,
          displayName,
          isIndividual,
          ownerFullName,
          ownerEmail,
          ownerPhone,
          ownerPassword,
          ownerConfirmPassword,
        }),
      });

      const result = await response.json();

      if (!result.success) {
        setError(result.error || "We could not send your application");
        setLoading(false);
        return;
      }

      setSubmitted(true);
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <OperatorAuthShell title="Check your email" subtitle="Then we look at your application" step={2} steps={STEPS}>
        <VerifyEmailStep email={ownerEmail.trim()} password={ownerPassword} />
      </OperatorAuthShell>
    );
  }

  return (
    <OperatorAuthShell title="Sell seats with us" subtitle="You run your vehicles. We bring you travellers." step={1} steps={STEPS}>
      <form onSubmit={handleSubmit} className="grid gap-4">
        <section className={panel}>
          <h2 className={panelTitle}>Your company</h2>
          <div className="mt-4 grid gap-4">
            <label>
              <span className={fieldLabel}>Name on your registration papers</span>
              <input required value={legalName} onChange={(e) => setLegalName(e.target.value)} autoComplete="organization" className={fieldInput} />
            </label>
            <label>
              <span className={fieldLabel}>Name travellers will see</span>
              <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={fieldInput} />
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base leading-snug">
              <input type="checkbox" checked={isIndividual} onChange={(e) => setIsIndividual(e.target.checked)} className="h-6 w-6 flex-none accent-[#0d2655]" />
              I own my vehicle myself. I have no registered company.
            </label>
          </div>
        </section>
        <section className={panel}>
          <h2 className={panelTitle}>You, the owner</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className={fieldLabel}>Your full name</span>
              <input required value={ownerFullName} onChange={(e) => setOwnerFullName(e.target.value)} autoComplete="name" className={fieldInput} />
            </label>
            <label>
              <span className={fieldLabel}>Email</span>
              <input required value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} type="email" autoComplete="email" className={fieldInput} />
            </label>
            <label>
              <span className={fieldLabel}>Phone number</span>
              <input required value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="0991 234 567" className={fieldInput} />
            </label>
            <label>
              <span className={fieldLabel}>Choose a password</span>
              <input required value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} type="password" minLength={8} autoComplete="new-password" className={fieldInput} />
            </label>
            <label>
              <span className={fieldLabel}>Type it again</span>
              <input required value={ownerConfirmPassword} onChange={(e) => setOwnerConfirmPassword(e.target.value)} type="password" minLength={8} autoComplete="new-password" className={fieldInput} />
            </label>
          </div>
          <p className="mt-2 text-sm text-slate-text">Use 8 letters or numbers, or more.</p>
          {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
          <button type="submit" disabled={loading} className={`${primaryButton} mt-5 w-full`}>{loading ? "Sending" : "Send my application"}</button>
          <p className="mt-4 flex flex-wrap items-center gap-x-2 border-t border-[#e6ebf3] pt-3 text-[15px] text-slate-text">Applied already? <Link href="/operator/login" className={textLink}>Sign in</Link></p>
        </section>
      </form>
    </OperatorAuthShell>
  );
}
