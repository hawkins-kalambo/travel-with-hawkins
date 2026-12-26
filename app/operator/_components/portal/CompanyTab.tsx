"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { FileUp } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import { daysUntilExpiry, malawiToday } from "@/lib/documentExpiry";
import { readFileAsDataUrl } from "./files";
import { Ask, count, Panel, Say, smallPlain, Tag, Waiting, type Tone } from "./look";
import { send } from "./send";

export type OperatorLogo = { status: string; url: string | null; pendingUrl: string | null; rejectionReason: string | null };
export type Company = {
  id: string;
  legalName: string;
  displayName: string;
  logo?: OperatorLogo;
  isIndividual: boolean;
  applicationStatus: string;
  paychanguConnectStatus: string;
};

const APPLICATION: Record<string, { text: string; tone: Tone; note: string }> = {
  submitted: { text: "We have your application", tone: "plain", note: "We are looking at it. We write to you if we need anything." },
  under_review: { text: "We are checking", tone: "plain", note: "We are checking your application now." },
  changes_required: { text: "Please change something", tone: "wait", note: "We need a few changes before we can approve you. Look in your email for what to change." },
  rejected: { text: "Not approved", tone: "bad", note: "We could not approve your application." },
  approved: { text: "Approved", tone: "good", note: "" },
};
const SERVICE: Record<string, string> = { intercity: "Buses", taxi: "Airport and taxi", car_hire: "Car hire" };
const SERVICE_STATE: Record<string, { text: string; tone: Tone }> = { approved: { text: "Approved", tone: "good" }, pending: { text: "We are checking", tone: "plain" }, rejected: { text: "Not approved", tone: "bad" }, suspended: { text: "Stopped for now", tone: "bad" } };
const words = (value: string) => value.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());

function About({ company, services }: { company: Company; services: { service_type: string; status: string }[] }) {
  const now = APPLICATION[company.applicationStatus] ?? { text: words(company.applicationStatus), tone: "plain" as Tone, note: "" };
  return (
    <Panel title="Your company" action={<Tag tone={now.tone}>{now.text}</Tag>}>
      {now.note && <p className="mt-2 text-[15px] leading-relaxed text-[#27394d]">{now.note}</p>}
      <dl className="mt-3 divide-y divide-[#e6ebf3] text-base">
        <div className="flex flex-wrap justify-between gap-x-4 py-2.5"><dt className="text-[#43566a]">Travellers see</dt><dd className="font-bold">{company.displayName}</dd></div>
        <div className="flex flex-wrap justify-between gap-x-4 py-2.5"><dt className="text-[#43566a]">{company.isIndividual ? "Owner" : "On your papers"}</dt><dd className="font-bold">{company.legalName}</dd></div>
        {services.map((service) => {
          const state = SERVICE_STATE[service.status] ?? { text: words(service.status), tone: "plain" as Tone };
          return <div key={service.service_type} className="flex flex-wrap items-center justify-between gap-x-4 py-2.5"><dt className="text-[#43566a]">{SERVICE[service.service_type] ?? words(service.service_type)}</dt><dd><Tag tone={state.tone}>{state.text}</Tag></dd></div>;
        })}
        <div className="flex flex-wrap justify-between gap-x-4 py-2.5"><dt className="text-[#43566a]">PayChangu account</dt><dd className="font-bold">{words(company.paychanguConnectStatus)}</dd></div>
      </dl>
    </Panel>
  );
}

function Logo({ first, isOwner }: { first: OperatorLogo; isOwner: boolean }) {
  const [logo, setLogo] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    const sent = await send("/api/operators/logo", "POST", { file: await readFileAsDataUrl(file) });
    if (sent.ok) {
      const me = await authFetch("/api/operators/me").then((response) => response.json()).catch(() => null);
      if (me?.success && me.operator?.logo) setLogo(me.operator.logo);
    } else setError(sent.error);
    setBusy(false);
  };
  const box = "grid h-24 w-24 place-items-center rounded-2xl bg-white object-contain p-1.5 ring-1 ring-[#d3dcea]";
  return (
    <Panel title="Your logo" note="Travellers see it next to your buses.">
      <div className="mt-4 flex flex-wrap items-start gap-5">
        <div className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage */}
          {logo.url ? <img src={logo.url} alt="Your logo" className={box} /> : <span className={`${box} text-sm text-slate-text`}>No logo</span>}
          {logo.url && <p className="mt-1.5 text-sm text-slate-text">In use</p>}
        </div>
        {logo.pendingUrl && (
          <div className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage */}
            <img src={logo.pendingUrl} alt="Your new logo" className={box} />
            <p className="mt-1.5 text-sm text-slate-text">We are checking</p>
          </div>
        )}
        {isOwner ? (
          <label className={`${smallPlain} cursor-pointer self-center focus-within:ring-4 focus-within:ring-orange/40`}>
            {busy ? "Sending" : logo.url || logo.pendingUrl ? "Change the logo" : "Add your logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void upload(event)} disabled={busy} />
          </label>
        ) : (
          <p className="self-center text-[15px] text-slate-text">Only the owner can change it.</p>
        )}
      </div>
      {logo.status === "rejected" && logo.rejectionReason && <div className="mt-4"><Say tone="bad">We could not use your last logo: {logo.rejectionReason}</Say></div>}
      {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
    </Panel>
  );
}

// --- Papers ----------------------------------------------------------------

type Paper = { id: string; subject_type: string; subject_id: string; document_type: string; status: string; expires_at: string | null; rejection_reason: string | null; created_at: string };
type Subject = { type: string; id: string; label: string };

const PAPERS = [
  { value: "business_registration", label: "Business registration", for: "operator" },
  { value: "tax_clearance", label: "Tax clearance", for: "operator" },
  { value: "insurance", label: "Insurance", for: "vehicle" },
  { value: "vehicle_registration", label: "Vehicle registration", for: "vehicle" },
  { value: "roadworthiness", label: "Certificate of fitness", for: "vehicle" },
  { value: "drivers_license", label: "Driving licence", for: "driver" },
  { value: "police_clearance", label: "Police clearance", for: "driver" },
  { value: "other", label: "Another paper", for: "" },
];
const paperName = (type: string) => PAPERS.find((paper) => paper.value === type)?.label ?? words(type);

/** How a paper stands today, from its date first and then our check. */
function paperState(paper: Paper): { text: string; tone: Tone; note: string } {
  const date = paper.expires_at ? new Date(`${paper.expires_at.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
  const left = paper.expires_at ? daysUntilExpiry(paper.expires_at) : null;
  if (paper.status === "rejected") return { text: "Send it again", tone: "bad", note: paper.rejection_reason ?? "We could not accept it." };
  if (paper.status === "expired" || (left !== null && left < 0)) return { text: "Run out", tone: "bad", note: date ? `It ran out on ${date}` : "" };
  if (left !== null && left <= 30) return { text: left === 0 ? "Runs out today" : `${count(left, "day")} left`, tone: "wait", note: `It runs out on ${date}` };
  const note = date ? `Good until ${date}` : "";
  if (paper.status === "pending") return { text: "We are checking", tone: "plain", note };
  return { text: "Good", tone: "good", note };
}

function Papers({ company, onChanged }: { company: Company; onChanged: () => void }) {
  const [papers, setPapers] = useState<Paper[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([{ type: "operator", id: company.id, label: "Your company" }]);
  const [whose, setWhose] = useState(0);
  const [type, setType] = useState("business_registration");
  const [expires, setExpires] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const get = (url: string) => authFetch(url).then((response) => response.json()).catch(() => ({ success: false }));
      const [listed, cars, people] = await Promise.all([get("/api/operators/documents"), get("/api/operators/vehicles"), get("/api/operators/drivers")]);
      if (!listed.success) return setError(listed.error || "We could not load your papers");
      setPapers(listed.documents);
      setSubjects([
        { type: "operator", id: company.id, label: "Your company" },
        ...(cars.success ? cars.vehicles.map((car: { id: string; registration_number: string; display_name?: string | null }) => ({ type: "vehicle", id: car.id, label: [car.display_name, car.registration_number].filter(Boolean).join(", ") })) : []),
        ...(people.success ? people.drivers.map((driver: { id: string; full_name: string }) => ({ type: "driver", id: driver.id, label: driver.full_name })) : []),
      ]);
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, [company.id]);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const groups = useMemo(() => {
    const rows = (papers ?? []).filter((paper) => paper.status !== "replaced");
    const known = subjects.map((subject) => ({ ...subject, papers: rows.filter((paper) => paper.subject_type === subject.type && paper.subject_id === subject.id) }));
    const rest = rows.filter((paper) => !subjects.some((subject) => subject.type === paper.subject_type && subject.id === paper.subject_id));
    return [...known, ...(rest.length ? [{ type: "other", id: "other", label: "Other", papers: rest }] : [])].filter((group) => group.papers.length);
  }, [papers, subjects]);
  const old = (papers ?? []).filter((paper) => paper.status === "replaced").length;
  const subject = subjects[whose] ?? subjects[0];
  const options = PAPERS.filter((paper) => !paper.for || paper.for === subject.type);

  const upload = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const sent = await send("/api/operators/documents", "POST", { subjectType: subject.type, subjectId: subject.id, documentType: type, file: await readFileAsDataUrl(file), expiresAt: expires || undefined });
    if (sent.ok) {
      setMessage(`${paperName(type)} sent. We check it and tell you here.`);
      setFile(null);
      setExpires("");
      await load();
      onChanged();
    } else setError(sent.error);
    setBusy(false);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-6">
      <Panel title="Your papers" note="We tell you before a paper runs out." className="h-fit">
        {!papers ? (error ? <div className="mt-4"><Say tone="bad">{error}</Say></div> : <Waiting />) : groups.length === 0 ? (
          <p className="mt-3 text-[15px] leading-relaxed text-slate-text">None yet. Send the papers of your company, each vehicle and each driver.</p>
        ) : (
          groups.map((group) => (
            <div key={`${group.type}-${group.id}`} className="mt-4">
              <h3 className="rounded-lg bg-[#eef3fa] px-3 py-2 text-[15px] font-bold text-navy">{group.label}</h3>
              <ul className="divide-y divide-[#e6ebf3]">
                {group.papers.map((paper) => {
                  const now = paperState(paper);
                  return (
                    <li key={paper.id} className="flex items-start justify-between gap-4 py-3">
                      <div className="min-w-0"><p className="text-base font-bold leading-snug">{paperName(paper.document_type)}</p>{now.note && <p className="text-[15px] leading-snug text-slate-text">{now.note}</p>}</div>
                      <Tag tone={now.tone}>{now.text}</Tag>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
        {old > 0 && <p className="mt-3 text-sm text-slate-text">{count(old, "older paper")} replaced by a newer one.</p>}
      </Panel>
      <Panel title="Send a paper" className="h-fit">
        <form onSubmit={(event) => void upload(event)} className="mt-4 grid gap-4">
          <label>
            <span className={fieldLabel}>Whose paper is it?</span>
            <select value={whose} onChange={(event) => { const index = Number(event.target.value); setWhose(index); setType(PAPERS.find((paper) => paper.for === subjects[index]?.type)?.value ?? "other"); }} className={fieldInput}>
              {subjects.map((item, index) => <option key={`${item.type}-${item.id}`} value={index}>{item.label}</option>)}
            </select>
          </label>
          <label><span className={fieldLabel}>Which paper?</span><select value={type} onChange={(event) => setType(event.target.value)} className={fieldInput}>{options.map((paper) => <option key={paper.value} value={paper.value}>{paper.label}</option>)}</select></label>
          <label><span className={fieldLabel}>Runs out on</span><input type="date" min={malawiToday()} value={expires} onChange={(event) => setExpires(event.target.value)} className={fieldInput} /><span className="mt-1 block text-sm text-slate-text">Leave it empty if it never runs out.</span></label>
          <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-[#a9b8cf] px-4 py-3 transition focus-within:ring-4 focus-within:ring-orange/40 hover:border-navy hover:bg-[#f4f8fd]">
            <FileUp size={24} aria-hidden="true" className="flex-none text-navy" />
            <span className="min-w-0 text-base font-bold [overflow-wrap:anywhere]">{file ? file.name : "Choose a photo or PDF"}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
          </label>
          {papers && error && <Say tone="bad">{error}</Say>}
          {message && <Say tone="good">{message}</Say>}
          <button type="submit" disabled={!file || busy} className={primaryButton}>{busy ? "Sending" : "Send it"}</button>
        </form>
      </Panel>
    </div>
  );
}

// --- Team --------------------------------------------------------------------

type Member = { id: string; userId: string; staffRole: string; status: string; fullName: string | null; email: string | null; phone: string | null };
/** What each role may do, as lib/operatorPermissions.ts gives it. */
const ROLES = [
  { value: "dispatcher", label: "Dispatcher", can: "Adds trips, sees passengers and checks tickets at the bus." },
  { value: "manager", label: "Manager", can: "Runs routes, buses, trips, papers and the team. Can't see the money." },
  { value: "booking_agent", label: "Booking agent", can: "Sees passengers, and answers paid airport trips." },
  { value: "finance_officer", label: "Finance officer", can: "Sees the money. Can't see passengers." },
  { value: "driver", label: "Driver", can: "Sees which trips leave next, and messages." },
  { value: "owner", label: "Owner", can: "Can do everything, and add other owners." },
];
const roleName = (role: string) => ROLES.find((item) => item.value === role)?.label ?? words(role);

function Team({ ownRole, me }: { ownRole: string; me?: string }) {
  const empty = { fullName: "", email: "", phone: "", staffRole: "dispatcher" };
  const [team, setTeam] = useState<Member[] | null>(null);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [password, setPassword] = useState<{ name: string; email: string; password: string } | null>(null);
  const [stopping, setStopping] = useState<Member | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/operators/staff")).json();
      if (result.success) setTeam(result.staff);
      else setError(result.error || "We could not load your team");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const invite = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setPassword(null);
    const sent = await send("/api/operators/staff", "POST", form);
    if (sent.ok) {
      setPassword({ name: form.fullName, email: form.email, password: String(sent.result.temporaryPassword ?? "") });
      setForm(empty);
      await load();
    } else setError(sent.error);
    setBusy(false);
  };
  const setStatus = async (member: Member, status: "active" | "suspended") => {
    setError("");
    const sent = await send(`/api/operators/staff/${member.id}`, "PATCH", { status });
    setStopping(null);
    if (sent.ok) await load();
    else setError(sent.error);
  };
  const role = ROLES.find((item) => item.value === form.staffRole);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-6">
      <Panel title="Your team" className="h-fit">
        {!team ? <Waiting /> : team.length === 0 ? <p className="mt-1.5 text-[15px] text-slate-text">Nobody yet.</p> : (
          <ul className="mt-1 divide-y divide-[#e6ebf3]">
            {team.map((member) => {
              const active = member.status === "active";
              return (
                <li key={member.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 last:pb-0">
                  <div className="min-w-0"><p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{member.fullName ?? member.email}</p><p className="text-[15px] leading-snug text-slate-text [overflow-wrap:anywhere]">{roleName(member.staffRole)}, {member.email}</p></div>
                  <div className="flex items-center gap-4">
                    {!active && <Tag tone="bad">Can&apos;t sign in</Tag>}
                    {member.userId === me && <Tag>You</Tag>}
                    {member.userId !== me && (ownRole === "owner" || member.staffRole !== "owner") && <button type="button" onClick={() => (active ? setStopping(member) : void setStatus(member, "active"))} className={`min-h-11 text-[15px] font-bold ${active ? "text-red-700" : "text-navy"}`}>{active ? "Stop access" : "Let them back in"}</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel title="Add someone" className="h-fit">
        {password && (
          <div role="status" className="mt-4 rounded-xl bg-orange-soft px-4 py-3.5 text-[15px] leading-relaxed">
            <p><span className="font-bold">{password.name} can sign in now.</span> Give them this password yourself. You won&apos;t see it again.</p>
            <p className="mt-2 [overflow-wrap:anywhere]">{password.email}</p>
            <p className="select-all font-mono text-xl font-bold [overflow-wrap:anywhere]">{password.password}</p>
          </div>
        )}
        <form onSubmit={(event) => void invite(event)} className="mt-4 grid gap-4">
          <label><span className={fieldLabel}>What will they do?</span><select value={form.staffRole} onChange={(event) => setForm({ ...form, staffRole: event.target.value })} className={fieldInput}>{ROLES.filter((item) => item.value !== "owner" || ownRole === "owner").map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>{role && <span className="mt-1.5 block text-[15px] leading-relaxed text-slate-text">{role.can}</span>}</label>
          <label><span className={fieldLabel}>Full name</span><input required autoComplete="off" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} className={fieldInput} /></label>
          <label><span className={fieldLabel}>Email</span><input required type="email" autoComplete="off" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={fieldInput} /></label>
          <label><span className={fieldLabel}>Phone number</span><input required type="tel" autoComplete="off" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="0991 234 567" className={fieldInput} /></label>
          {error && <Say tone="bad">{error}</Say>}
          <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Adding" : "Add them"}</button>
        </form>
      </Panel>
      {stopping && <Ask title={`Stop ${stopping.fullName ?? stopping.email}?`} yes="Stop access" danger onYes={() => setStatus(stopping, "suspended")} onClose={() => setStopping(null)}><p>They can&apos;t open your portal any more. You can let them back in at any time.</p></Ask>}
    </div>
  );
}

export default function CompanyTab({ company, services, role, me, can, onChanged }: { company: Company; services: { service_type: string; status: string }[]; role: string; me?: string; can: (permission: string) => boolean; onChanged: () => void }) {
  return (
    <div className="grid gap-4 lg:gap-6">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-6">
        <About company={company} services={services} />
        {company.logo && <Logo first={company.logo} isOwner={role === "owner"} />}
      </div>
      {can("manageDocuments") && <Papers company={company} onChanged={onChanged} />}
      {can("manageStaff") && <Team ownRole={role} me={me} />}
    </div>
  );
}
