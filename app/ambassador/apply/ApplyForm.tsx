"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Camera } from "lucide-react";
import { formatMwk } from "@/lib/currency";
import { shrinkPhoto } from "@/lib/photo";
import { normalizeMalawiPhone } from "@/lib/phoneNumbers";
import { buildWhatsAppLink } from "@/lib/whatsappLink";
import { fetchAllUniversities, type ActiveUniversity } from "@/lib/universitiesClient";
import JourneyBand from "@/app/components/booking/JourneyBand";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { Panel, Say, textLink } from "@/app/components/portal/look";
import HowItWorks from "../_components/HowItWorks";

const STEPS = ["You", "Studies", "Why you", "Check"] as const;
const EMPTY = { full_name: "", student_id: "", email: "", phone: "", whatsapp_number: "", university: "", faculty: "", program: "", year_of_study: "", motivation: "", leadership_experience: "", marketing_experience: "", communities: "" };
type Field = keyof typeof EMPTY;
type Problem = Field | "photo" | "agree";

const MAY_SKIP: Problem[] = ["communities", "leadership_experience", "marketing_experience"];
const ON_STEP: Record<number, Problem[]> = {
  1: ["full_name", "student_id", "email", "phone", "whatsapp_number"],
  2: ["university", "faculty", "program", "year_of_study"],
  3: ["motivation", "photo", "agree"],
};

export default function ApplyForm({ earn }: { earn: { least: number; most: number } | null }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState("");
  const [agree, setAgree] = useState(false);
  const [checked, setChecked] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [universities, setUniversities] = useState<ActiveUniversity[]>([]);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Every university, also one we do not serve yet: that is how a campus
    // finds its first ambassadors.
    void fetchAllUniversities().then((all) => {
      setUniversities(all);
      if (all.length === 1) setForm((now) => ({ ...now, university: now.university || all[0].name }));
    });
  }, []);

  const problem = (name: Problem): string => {
    if (name === "photo") return photoError || (photo ? "" : "Add a photo of yourself");
    if (name === "agree") return agree ? "" : "Tick the box to go on";
    const value = form[name].trim();
    if (name === "whatsapp_number") return value && !normalizeMalawiPhone(value) ? "Check this number" : "";
    if (MAY_SKIP.includes(name)) return "";
    if (!value) return name === "university" || name === "year_of_study" ? "Choose one" : "Fill this in";
    if (name === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? "" : "Check the email address";
    if (name === "phone") return normalizeMalawiPhone(value) ? "" : "Use a Malawi number, like 0991 234 567";
    if (name === "motivation") return value.length < 30 ? "Tell us a little more" : "";
    return "";
  };
  const go = (to: number) => {
    setStep(to);
    setChecked(false);
    setError("");
    top.current?.scrollIntoView({ block: "start" });
  };
  const next = (event: FormEvent) => {
    event.preventDefault();
    if (step === 4) return void submit();
    const wrong = ON_STEP[step].find((name) => problem(name));
    if (!wrong) return go(step + 1);
    setChecked(true);
    window.setTimeout(() => document.getElementById(wrong)?.focus(), 0);
  };
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, university_id: universities.find((one) => one.name === form.university)?.id, termsAccepted: agree, profileImageBase64: photo }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) return setError(body?.error || "We could not send your application. Try again.");
      setSent(true);
      top.current?.scrollIntoView({ block: "start" });
    } catch {
      setError("We could not reach the server. Check your connection. What you wrote is still here.");
    } finally {
      setBusy(false);
    }
  };
  const choosePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoError("");
    try {
      setPhoto(await shrinkPhoto(file));
    } catch (wrong) {
      setPhotoError(wrong instanceof Error ? wrong.message : "We could not open that photo.");
      setChecked(true);
    }
  };

  const wrongNote = (name: Problem) => (checked && problem(name) ? <span id={`${name}-wrong`} className="mt-1.5 block text-sm font-semibold text-red-700">{problem(name)}</span> : null);
  const given = (name: Field) => ({
    id: name,
    value: form[name],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [name]: event.target.value }),
    "aria-invalid": checked && Boolean(problem(name)),
    "aria-describedby": checked && problem(name) ? `${name}-wrong` : undefined,
    className: `${fieldInput} ${checked && problem(name) ? "!border-red-600" : ""}`,
  });
  const field = (name: Field, label: string, control: ReactNode, wide = false) => <div className={wide ? "sm:col-span-2" : ""}><label htmlFor={name} className={fieldLabel}>{label}</label>{control}{wrongNote(name)}</div>;

  const title = sent ? "We have your application" : "Be our ambassador";
  const subtitle = sent ? "Thank you. Now it is our turn." : "Share your code on campus. Earn when people travel.";
  const answers: { on: number; name: string; rows: [string, string][] }[] = [
    { on: 1, name: "You", rows: [["Name", form.full_name], ["Student number", form.student_id], ["Email", form.email], ["Phone", form.phone], ["WhatsApp", form.whatsapp_number]] },
    { on: 2, name: "Studies", rows: [["University", form.university], ["Faculty", form.faculty], ["Programme", form.program], ["Year", form.year_of_study]] },
    { on: 3, name: "Why you", rows: [["Why you want it", form.motivation], ["Leading", form.leadership_experience], ["Selling", form.marketing_experience], ["Groups", form.communities]] },
  ];

  return (
    <div className="bg-off-white text-navy-midnight">
      <div ref={top} className="scroll-mt-24" />
      <JourneyBand title={title} subtitle={subtitle} {...(sent ? {} : { step, steps: STEPS, stepsLabel: "Applying" })} />
      <main className="mx-auto grid max-w-6xl items-start gap-4 px-4 pb-16 pt-4 sm:px-8 lg:grid-cols-[1.25fr_1fr] lg:gap-6 lg:pt-8">
        {sent ? (
          <Panel title="What happens now">
            <p className="mt-3 text-base leading-relaxed text-[#27394d]">We read your application and write to <span className="font-bold [overflow-wrap:anywhere]">{form.email}</span> within 3 to 5 working days. If the answer is yes, you get your own code and a login.</p>
            <Link href="/" className={`${primaryButton} mt-5`}>Back to the website</Link>
          </Panel>
        ) : (
          <form noValidate onSubmit={next} className={panel}>
            {step === 1 && (
              <>
                <h2 className={panelTitle}>Who are you?</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {field("full_name", "Full name", <input autoComplete="name" {...given("full_name")} />, true)}
                  {field("student_id", "Student number", <input autoComplete="off" {...given("student_id")} />)}
                  {field("email", "Email", <input type="email" autoComplete="email" {...given("email")} />)}
                  {field("phone", "Phone number", <input type="tel" autoComplete="tel" placeholder="0991 234 567" {...given("phone")} />)}
                  {field("whatsapp_number", "WhatsApp number, if different", <input type="tel" {...given("whatsapp_number")} />)}
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <h2 className={panelTitle}>What do you study?</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {field("university", "University", universities.length ? <select {...given("university")}><option value="">Choose your university</option>{universities.map((one) => <option key={one.id} value={one.name}>{one.name}</option>)}</select> : <input {...given("university")} />, true)}
                  {field("faculty", "Faculty", <input {...given("faculty")} />)}
                  {field("program", "Programme", <input {...given("program")} />)}
                  {field("year_of_study", "Year of study", <select {...given("year_of_study")}><option value="">Choose</option>{[1, 2, 3, 4, 5, 6].map((year) => <option key={year} value={year}>Year {year}</option>)}</select>)}
                </div>
              </>
            )}
            {step === 3 && (
              <>
                <h2 className={panelTitle}>Why you?</h2>
                <div className="mt-4 grid gap-4">
                  {field("motivation", "Why do you want to be an ambassador?", <textarea rows={4} {...given("motivation")} />)}
                  {field("communities", "Which groups on campus are you in? (you may skip this)", <input placeholder="Clubs, sports, church, class groups" {...given("communities")} />)}
                  {field("leadership_experience", "Have you led anything before? (you may skip this)", <textarea rows={2} {...given("leadership_experience")} />)}
                  {field("marketing_experience", "Have you sold or promoted anything? (you may skip this)", <textarea rows={2} {...given("marketing_experience")} />)}
                  <div>
                    <p className={fieldLabel}>A clear photo of you</p>
                    <label className={`flex cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed p-4 transition focus-within:ring-4 focus-within:ring-orange/40 hover:border-navy ${checked && problem("photo") ? "border-red-600" : "border-[#a9b8cf]"}`}>
                      {photo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- the photo just chosen, still on this phone
                        <img src={photo} alt="The photo you chose" className="h-20 w-20 flex-none rounded-full object-cover" />
                      ) : (
                        <span className="grid h-20 w-20 flex-none place-items-center rounded-full bg-[#e4ecf7] text-navy"><Camera size={28} aria-hidden="true" /></span>
                      )}
                      <span className="text-base font-bold text-navy">{photo ? "Change the photo" : "Take or choose a photo"}</span>
                      <input id="photo" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => void choosePhoto(event)} />
                    </label>
                    {wrongNote("photo")}
                  </div>
                  <div>
                    <label className="flex cursor-pointer items-start gap-3 text-base leading-relaxed">
                      <input id="agree" type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} className="mt-0.5 h-6 w-6 flex-none accent-[#0d2655]" />
                      I will be honest and polite when I speak for Travel with Hawkins.
                    </label>
                    {wrongNote("agree")}
                  </div>
                </div>
              </>
            )}
            {step === 4 && (
              <>
                <h2 className={panelTitle}>Is everything right?</h2>
                {answers.map(({ on, name, rows }) => (
                  <section key={name} className="mt-4 border-t border-[#e6ebf3] pt-2 first-of-type:border-0">
                    <div className="flex items-center justify-between gap-3"><h3 className="text-base font-extrabold text-navy">{name}</h3><button type="button" onClick={() => go(on)} className={textLink}>Change</button></div>
                    <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                      {rows.filter(([, value]) => value.trim()).map(([label, value]) => <div key={label} className={value.length > 60 ? "sm:col-span-2" : ""}><dt className="text-sm text-slate-text">{label}</dt><dd className="whitespace-pre-line text-base font-semibold leading-snug [overflow-wrap:anywhere]">{value}</dd></div>)}
                    </dl>
                  </section>
                ))}
                {error && <div className="mt-5"><Say tone="bad">{error}</Say></div>}
              </>
            )}
            <div className={`mt-6 grid gap-2.5 ${step > 1 ? "grid-cols-[auto_1fr]" : ""}`}>
              {step > 1 && <button type="button" disabled={busy} onClick={() => go(step - 1)} className={secondaryButton}>Back</button>}
              <button type="submit" disabled={busy} className={primaryButton}>{step < 4 ? "Next" : busy ? "Sending" : "Send my application"}</button>
            </div>
            {step === 1 && <p className="mt-4 flex flex-wrap items-center gap-x-2 border-t border-[#e6ebf3] pt-3 text-[15px] text-slate-text">An ambassador already? <Link href="/ambassador/login" className={textLink}>Sign in</Link></p>}
          </form>
        )}
        <div className="contents lg:grid lg:gap-6">
          {earn && !sent && (
            <section className={`${step === 1 ? "max-lg:order-first" : ""} rounded-[20px] bg-navy p-5 text-white sm:p-7`}>
              <p className="text-[15px] font-semibold text-[#dbe4f2]">You earn, for each booking somebody pays</p>
              <p className="mt-1.5 text-[30px] font-extrabold leading-tight tracking-[-0.02em] tabular-nums">{earn.least === earn.most ? formatMwk(earn.most) : `${formatMwk(earn.least)} to ${earn.most.toLocaleString("en-US")}`}</p>
              <p className="mt-1.5 text-[15px] leading-snug text-[#dbe4f2]">How much depends on the trip.</p>
            </section>
          )}
          <HowItWorks />
          <Panel title="Questions?" note="Write to us, and we help you apply.">
            <a href={buildWhatsAppLink("Hello, I have a question about being an ambassador.")} target="_blank" rel="noopener noreferrer" className={textLink}>Ask on WhatsApp</a>
          </Panel>
        </div>
      </main>
    </div>
  );
}
