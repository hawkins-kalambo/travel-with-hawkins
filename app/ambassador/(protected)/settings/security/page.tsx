"use client";

import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/auth";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import { Panel, Say } from "@/app/components/portal/look";

export default function AmbassadorSecurityPage() {
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setDone(false);
    if (next.length < 8) return setError("Use 8 letters or numbers, or more.");
    if (next !== again) return setError("The two new passwords are not the same.");
    setBusy(true);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user?.email) throw new Error("Please sign in again first.");
      const { error: wrong } = await supabase.auth.signInWithPassword({ email: data.user.email, password: now });
      if (wrong) throw new Error("The password you use now is not right.");
      const { error: refused } = await supabase.auth.updateUser({ password: next });
      if (refused) throw new Error(refused.message || "We could not change your password.");
      setDone(true);
      setNow("");
      setNext("");
      setAgain("");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We could not change your password.");
    } finally {
      setBusy(false);
    }
  };

  const type = show ? "text" : "password";
  return (
    <Panel className="max-w-xl">
      <form onSubmit={(event) => void save(event)} className="grid gap-4">
        <label><span className={fieldLabel}>Password you use now</span><input required type={type} autoComplete="current-password" value={now} onChange={(event) => setNow(event.target.value)} className={fieldInput} /></label>
        <label><span className={fieldLabel}>New password</span><input required type={type} minLength={8} autoComplete="new-password" value={next} onChange={(event) => setNext(event.target.value)} className={fieldInput} /><span className="mt-1.5 block text-sm text-slate-text">8 letters or numbers, or more. Longer is safer.</span></label>
        <label><span className={fieldLabel}>New password again</span><input required type={type} minLength={8} autoComplete="new-password" value={again} onChange={(event) => setAgain(event.target.value)} className={fieldInput} /></label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base"><input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} className="h-6 w-6 flex-none accent-[#0d2655]" />Show the passwords</label>
        {error && <Say tone="bad">{error}</Say>}
        {done && <Say tone="good">Your password is changed. Use the new one next time you sign in.</Say>}
        <button type="submit" disabled={busy} className={`${primaryButton} w-full sm:w-auto sm:justify-self-start`}>{busy ? "Saving" : "Change password"}</button>
      </form>
    </Panel>
  );
}
