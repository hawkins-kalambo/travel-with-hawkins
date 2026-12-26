"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { shrinkPhoto } from "@/lib/photo";
import { fieldInput, fieldLabel, primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { Panel, Say } from "@/app/components/portal/look";
import { send } from "@/app/components/portal/send";
import { useAmbassador } from "../../_components/AmbassadorProvider";

export default function AmbassadorProfilePage() {
  const { me, code, reload } = useAmbassador();
  const [phone, setPhone] = useState(me.phone ?? "");
  const [whatsApp, setWhatsApp] = useState(me.whatsapp_number ?? "");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setMessage("");
    try {
      setPhoto(await shrinkPhoto(file));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We could not open that photo.");
    }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const sent = await send("/api/ambassadors/me", "PATCH", { phone, whatsapp_number: whatsApp, ...(photo ? { profileImageBase64: photo } : {}) });
    if (sent.ok) {
      setMessage("Your changes are saved.");
      setPhoto(null);
      await reload();
    } else setError(sent.error);
    setBusy(false);
  };

  const picture = photo ?? me.profile_image_url;
  const facts = [["Your code", code], ["Email", me.email], ["University", me.university], ["Programme", me.program], ["Year of study", me.year_of_study], ["Student number", me.student_id]].filter(([, value]) => value);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-6">
      <Panel>
        <form onSubmit={(event) => void save(event)}>
          <div className="flex items-center gap-4">
            {picture ? (
              <Image src={picture} width={84} height={84} unoptimized={Boolean(photo)} className="h-[84px] w-[84px] flex-none rounded-full object-cover" alt="Your photo" />
            ) : (
              <span aria-hidden="true" className="grid h-[84px] w-[84px] flex-none place-items-center rounded-full bg-navy text-2xl font-extrabold text-white">{(me.full_name ?? "Me").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("")}</span>
            )}
            <div className="min-w-0">
              <p className="text-xl font-extrabold leading-tight text-navy [overflow-wrap:anywhere]">{me.full_name}</p>
              <label className="mt-1 inline-flex min-h-11 cursor-pointer items-center text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4 focus-within:ring-4 focus-within:ring-orange/40">
                {picture ? "Change the photo" : "Add a photo"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void choose(event)} />
              </label>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label><span className={fieldLabel}>Phone number</span><input required type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={fieldInput} /></label>
            <label><span className={fieldLabel}>WhatsApp number</span><input type="tel" value={whatsApp} onChange={(event) => setWhatsApp(event.target.value)} placeholder="0991 234 567" className={fieldInput} /></label>
          </div>
          {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
          {message && <div className="mt-4"><Say tone="good">{message}</Say></div>}
          <button type="submit" disabled={busy} className={`${primaryButton} mt-5 w-full sm:w-auto`}>{busy ? "Saving" : "Save"}</button>
        </form>
      </Panel>
      <Panel title="From your application" note="To change something here, write to us in Messages.">
        <dl className="mt-3 divide-y divide-[#e6ebf3]">
          {facts.map(([label, value]) => <div key={String(label)} className="flex justify-between gap-4 py-3"><dt className="flex-none text-[15px] text-slate-text">{label}</dt><dd className="min-w-0 text-right text-[15px] font-bold [overflow-wrap:anywhere]">{value}</dd></div>)}
        </dl>
        <Link href="/ambassador/settings/security" className={`${secondaryButton} mt-4 w-full`}>Change password</Link>
      </Panel>
    </div>
  );
}
