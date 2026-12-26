"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { authFetch } from "@/lib/auth";
import { BOARD_AREAS, BOARD_COUNTS_FROM, CHOICES, clock, DECISIONS, fullDay, shortDay, tally, type AgendaItem, type AgreedItem, type BoardArea, type Choice, type Decision } from "@/lib/board";
import ReportsTab from "./ReportsTab";
import { buttonDanger, buttonPrimary, buttonSecondary, Card, inputClass, labelClass, Notice, PageHeading, Pill } from "@/app/operator/_components/portal/ui";

type Advisor = { id: string; email: string; name: string; about: string | null; isChair: boolean; joined: boolean; lastSeenAt: string | null };
type Advice = { id: string; advisorId: string; area: BoardArea; body: string; status: "sent" | "replied" | "done"; reply: string | null; repliedBy: string | null; createdAt: string };
type Vote = { id: string; question: string; gain: string | null; cost: string | null; risk: string | null; closesAt: string; decision: Decision | null; decisionNote: string | null; ballots: { advisorId: string; choice: Choice; reason: string | null }[] };
type Meeting = { id: string; title: string; startsAt: string; endsAt: string; place: string | null; agenda: AgendaItem[]; agreed: AgreedItem[]; cancelled: boolean; replies: { advisorId: string; coming: boolean }[] };
type Paper = { id: string; title: string; meetingId: string | null; voteId: string | null; createdAt: string; readBy: string[] };
type Data = {
  canInvite: boolean;
  advisors: Advisor[];
  update: { body: string; author: string; planSteps: string[]; planAt: number; createdAt: string } | null;
  advice: Advice[];
  votes: Vote[];
  meetings: Meeting[];
  papers: Paper[];
  companies: { id: string; name: string; status: string; isTest: boolean }[];
  testBookings: { bookingId: string; name: string; travelDate: string }[];
};
type ActResult = { success?: boolean; error?: string; emailed?: boolean | number } | null;
type Act = (body: Record<string, unknown>, done: string) => Promise<boolean>;

const TABS = [
  { key: "waiting", label: "Waiting for you" },
  { key: "advisors", label: "Advisors" },
  { key: "reports", label: "Monthly reports" },
  { key: "votes", label: "Votes" },
  { key: "meetings", label: "Meetings" },
  { key: "papers", label: "Papers" },
  { key: "note", label: "Note to the board" },
  { key: "tests", label: "Left out" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const textarea = `${inputClass} py-2.5`;
// Times are typed and shown in Malawi time (UTC+2 all year).
const toInstant = (local: string) => (local ? new Date(`${local}:00+02:00`).toISOString() : "");
const toLocal = (iso: string) => new Date(Date.parse(iso) + 2 * 3600_000).toISOString().slice(0, 16);

export default function AdminBoardPage() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("waiting");
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const load = useCallback(async () => {
    const result = await authFetch("/api/admin/board").then((res) => res.json()).catch(() => null);
    if (result?.success) setData(result);
    else setMessage({ tone: "error", text: result?.error ?? "Couldn't reach the server. Try again." });
  }, []);
  useEffect(() => {
    const first = window.setTimeout(() => {
      // The email about a report links straight to its tab.
      const asked = new URLSearchParams(window.location.search).get("tab");
      if (TABS.some((item) => item.key === asked)) setTab(asked as Tab);
      void load();
    }, 0);
    return () => window.clearTimeout(first);
  }, [load]);

  const finish = async (result: ActResult, done: string) => {
    // Saved, but nobody was emailed: say so, so the team can tell the board another way.
    const unsent = result?.success && (result.emailed === false || result.emailed === 0);
    setMessage(unsent ? { tone: "error", text: "It is saved, but the email did not go out. Please tell them yourself." } : result?.success ? { tone: "success", text: done } : { tone: "error", text: result?.error ?? "That didn't work. Try again." });
    if (result?.success) await load();
    return Boolean(result?.success);
  };
  const act: Act = async (body, done) =>
    finish(await authFetch("/api/admin/board", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((res) => res.json()).catch(() => null), done);

  const [now] = useState(() => Date.now());
  const toAnswer = data?.advice.filter((a) => a.status !== "done") ?? [];
  const toDecide = data?.votes.filter((v) => !v.decision && Date.parse(v.closesAt) <= now) ?? [];
  const waiting = toAnswer.filter((a) => a.status === "sent").length + toDecide.length;

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeading title="Board of Advisors" subtitle="What the board sees, and what it is waiting for from you." />
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div role="tablist" aria-label="Board" className="-mx-1 flex flex-wrap gap-2 px-1">
        {TABS.map((item) => (
          <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => { setTab(item.key); setMessage(null); }} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${tab === item.key ? "bg-navy text-white" : "border border-slate-300 bg-white text-navy hover:border-navy/40"}`}>
            {item.label}
            {item.key === "waiting" && waiting > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1 text-xs font-bold text-navy-midnight">{waiting}</span>}
          </button>
        ))}
      </div>
      {!data ? (
        !message && <div role="status" aria-label="Loading" className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      ) : (
        <>
          {tab === "waiting" && (
            <>
              {toAnswer.length + toDecide.length === 0 && <Card title="Nothing is waiting"><p className="text-sm text-slate-600">Advice to answer and votes to decide show here.</p></Card>}
              {toDecide.map((vote) => <Decide key={vote.id} vote={vote} advisors={data.advisors} act={act} />)}
              {toAnswer.map((advice) => <Answer key={`${advice.id}-${advice.status}`} advice={advice} name={nameOf(data, advice.advisorId)} act={act} />)}
            </>
          )}
          {tab === "advisors" && <Advisors data={data} act={act} />}
          {tab === "reports" && <ReportsTab />}
          {tab === "votes" && <Votes data={data} now={now} act={act} />}
          {tab === "meetings" && <Meetings data={data} now={now} act={act} />}
          {tab === "papers" && <Papers data={data} act={act} finish={finish} />}
          {tab === "note" && <Note key={data.update?.createdAt ?? "new"} data={data} act={act} />}
          {tab === "tests" && <Tests data={data} act={act} />}
        </>
      )}
    </div>
  );
}

const nameOf = (data: { advisors: Advisor[] }, id: string) => data.advisors.find((a) => a.id === id)?.name ?? "A former advisor";

/** A form that shows it is busy and clears itself when the action worked. */
function ActForm({ onSend, label, children, reset = true }: { onSend: (form: FormData) => Promise<boolean>; label: string; children: ReactNode; reset?: boolean }) {
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    const ok = await onSend(new FormData(form));
    setBusy(false);
    if (ok && reset) form.reset();
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4">
      {children}
      <div><button type="submit" disabled={busy} className={buttonPrimary}>{busy ? "Saving" : label}</button></div>
    </form>
  );
}
const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function Answer({ advice, name, act }: { advice: Advice; name: string; act: Act }) {
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <b className="text-slate-900">{name}</b>
        <span className="text-slate-600">{shortDay(advice.createdAt)}</span>
        <Pill tone="grey">{BOARD_AREAS[advice.area]}</Pill>
        {advice.status === "replied" && <Pill tone="blue">Answered, not done</Pill>}
      </div>
      <p className="mb-4 whitespace-pre-line text-base text-slate-900 [overflow-wrap:anywhere]">{advice.body}</p>
      <ActForm label="Send answer" reset={false} onSend={(form) => act({ action: "answer", id: advice.id, reply: value(form, "reply"), done: form.get("done") === "on" }, `Your answer was sent to ${name}.`)}>
        <div>
          <label htmlFor={`reply-${advice.id}`} className={labelClass}>Your answer</label>
          <textarea id={`reply-${advice.id}`} name="reply" rows={3} required maxLength={2000} defaultValue={advice.reply ?? ""} className={textarea} />
        </div>
        <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-slate-700"><input type="checkbox" name="done" className="h-5 w-5 accent-[#0d2655]" />We have done this</label>
      </ActForm>
    </Card>
  );
}

function Ballots({ vote, advisors }: { vote: Vote; advisors: Advisor[] }) {
  const result = tally(vote.ballots);
  return (
    <div className="text-sm">
      <p className="font-semibold text-slate-900">{result.for} for, {result.against} against, {result.abstain} can&apos;t vote. {vote.ballots.length} of {advisors.length} voted.</p>
      {vote.ballots.length > 0 && (
        <details className="mt-1">
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-navy">See each vote and reason</summary>
          <ul className="grid gap-2">
            {vote.ballots.map((ballot) => (
              <li key={ballot.advisorId} className="rounded-xl bg-slate-50 px-4 py-2.5"><b>{nameOf({ advisors }, ballot.advisorId)}: {CHOICES[ballot.choice]}</b>{ballot.reason && <span className="block whitespace-pre-line text-slate-700">{ballot.reason}</span>}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Decide({ vote, advisors, act }: { vote: Vote; advisors: Advisor[]; act: Act }) {
  return (
    <Card title={vote.question} action={<Pill tone="orange">Closed {shortDay(vote.closesAt)}</Pill>}>
      <Ballots vote={vote} advisors={advisors} />
      <div className="mt-4">
        <ActForm label="Tell the board" onSend={(form) => act({ action: "decide", id: vote.id, decision: value(form, "decision"), note: value(form, "note") }, "The board can see your decision.")}>
          <div>
            <label htmlFor={`decision-${vote.id}`} className={labelClass}>What did the founders decide?</label>
            <select id={`decision-${vote.id}`} name="decision" required defaultValue="" className={inputClass}>
              <option value="" disabled>Choose</option>
              {Object.entries(DECISIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <div><label htmlFor={`note-${vote.id}`} className={labelClass}>Why, in a few words</label><textarea id={`note-${vote.id}`} name="note" rows={2} maxLength={600} className={textarea} /></div>
        </ActForm>
      </div>
    </Card>
  );
}

function Advisors({ data, act }: { data: Data; act: Act }) {
  return (
    <>
      <Card title={`${data.advisors.length} on the board`}>
        {data.advisors.length === 0 ? (
          <p className="text-sm text-slate-600">Nobody yet. Invite yourself first to see what the board sees.</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {data.advisors.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">{a.name}{a.isChair && <Pill tone="blue">Chair</Pill>}{!a.joined && <Pill tone="orange">Not joined yet</Pill>}</p>
                  <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">{[a.email, a.about, a.lastSeenAt ? `last here ${shortDay(a.lastSeenAt)}` : null].filter(Boolean).join(", ")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={buttonSecondary} onClick={() => void act({ action: "chair", id: a.id, isChair: !a.isChair }, a.isChair ? `${a.name} is no longer the chair.` : `${a.name} is the chair.`)}>{a.isChair ? "Not chair" : "Make chair"}</button>
                  {data.canInvite && !a.joined && <button type="button" className={buttonSecondary} onClick={() => void act({ action: "resend", id: a.id }, `Invitation sent again to ${a.email}.`)}>Send again</button>}
                  {data.canInvite && <button type="button" className={buttonDanger} onClick={() => window.confirm(`Remove ${a.name} from the board? They can't sign in any more. Their advice and votes stay.`) && void act({ action: "remove", id: a.id }, `${a.name} is off the board.`)}>Remove</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {data.canInvite && (
        <Card title="Invite an advisor">
          <ActForm label="Send invitation" onSend={(form) => act({ action: "invite", name: value(form, "name"), email: value(form, "email"), about: value(form, "about") }, `Invitation sent to ${value(form, "email")}.`)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="name" className={labelClass}>Name, as they like it written</label><input id="name" name="name" required maxLength={120} placeholder="Mrs T. Nkhoma" className={inputClass} /></div>
              <div><label htmlFor="email" className={labelClass}>Email</label><input id="email" name="email" type="email" required maxLength={200} className={inputClass} /></div>
            </div>
            <div><label htmlFor="about" className={labelClass}>What they know well (optional)</label><input id="about" name="about" maxLength={200} placeholder="Transport safety" className={inputClass} /></div>
          </ActForm>
        </Card>
      )}
    </>
  );
}

function Votes({ data, now, act }: { data: Data; now: number; act: Act }) {
  return (
    <>
      <Card title="Ask the board to vote">
        <ActForm label="Open the vote and email the board" onSend={(form) => act({ action: "openVote", question: value(form, "question"), gain: value(form, "gain"), cost: value(form, "cost"), risk: value(form, "risk"), closesAt: toInstant(value(form, "closesAt")) }, "The vote is open, and the board has an email.")}>
          <div><label htmlFor="question" className={labelClass}>The question</label><input id="question" name="question" required minLength={5} maxLength={200} placeholder="Should we sell tickets to Dar es Salaam?" className={inputClass} /></div>
          <div className="grid gap-4 lg:grid-cols-3">
            {[["gain", "What we gain"], ["cost", "What it costs"], ["risk", "The risk"]].map(([key, label]) => (
              <div key={key}><label htmlFor={key} className={labelClass}>{label}</label><textarea id={key} name={key} rows={3} maxLength={600} className={textarea} /></div>
            ))}
          </div>
          <div className="max-w-xs"><label htmlFor="closesAt" className={labelClass}>Closes on</label><input id="closesAt" name="closesAt" type="datetime-local" required className={inputClass} /></div>
        </ActForm>
      </Card>
      {data.votes.map((vote) => (
        <Card key={vote.id} title={vote.question} action={<Pill tone={vote.decision ? "green" : Date.parse(vote.closesAt) > now ? "blue" : "orange"}>{vote.decision ? DECISIONS[vote.decision] : Date.parse(vote.closesAt) > now ? `Open until ${shortDay(vote.closesAt)}, ${clock(vote.closesAt)}` : "Waiting for your decision"}</Pill>}>
          <Ballots vote={vote} advisors={data.advisors} />
        </Card>
      ))}
    </>
  );
}

function Meetings({ data, now, act }: { data: Data; now: number; act: Act }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <>
      {adding ? <Card title="Plan a meeting"><MeetingForm act={act} onDone={() => setAdding(false)} /></Card> : <div><button type="button" className={buttonPrimary} onClick={() => setAdding(true)}>Plan a meeting</button></div>}
      {data.meetings.length === 0 && !adding && <Card><p className="text-sm text-slate-600">No meetings yet.</p></Card>}
      {data.meetings.map((m) => {
        const past = Date.parse(m.endsAt) <= now;
        const coming = m.replies.filter((r) => r.coming);
        return (
          <Card key={m.id} title={m.title} action={<Pill tone={m.cancelled ? "red" : past ? "grey" : "blue"}>{m.cancelled ? "Cancelled" : past ? "Held" : "Planned"}</Pill>}>
            <p className="text-sm text-slate-700">{fullDay(m.startsAt)}, {clock(m.startsAt)} to {clock(m.endsAt)}</p>
            {m.place && <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">{m.place}</p>}
            <p className="mt-1 text-sm text-slate-700">{coming.length} coming{coming.length ? `: ${coming.map((r) => nameOf(data, r.advisorId)).join(", ")}` : ""}. {m.replies.length - coming.length} can&apos;t come.</p>
            {editing === m.id ? (
              <div className="mt-4"><MeetingForm key={m.id} meeting={m} past={past} act={act} onDone={() => setEditing(null)} /></div>
            ) : (
              !m.cancelled && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className={buttonSecondary} onClick={() => setEditing(m.id)}>{past ? "Write what was agreed" : "Change"}</button>
                  {!past && <button type="button" className={buttonDanger} onClick={() => window.confirm("Cancel this meeting and email the board?") && void act({ action: "cancelMeeting", id: m.id }, "The meeting is cancelled, and the board has an email.")}>Cancel meeting</button>}
                </div>
              )
            )}
          </Card>
        );
      })}
    </>
  );
}

function MeetingForm({ meeting, past = false, act, onDone }: { meeting?: Meeting; past?: boolean; act: Act; onDone: () => void }) {
  const [agenda, setAgenda] = useState<AgendaItem[]>(meeting?.agenda.length ? meeting.agenda : [{ time: "", item: "", who: "" }]);
  const [agreed, setAgreed] = useState<AgreedItem[]>(meeting?.agreed.length ? meeting.agreed : [{ text: "", owner: "", done: false }]);
  const key = meeting?.id ?? "new";
  const send = async (form: FormData) => {
    const day = value(form, "day");
    const ok = await act(
      { action: "meeting", id: meeting?.id, title: value(form, "title"), startsAt: toInstant(`${day}T${value(form, "from")}`), endsAt: toInstant(`${day}T${value(form, "until")}`), place: value(form, "place"), agenda, agreed: agreed.filter((row) => row.text.trim()) },
      meeting ? "The meeting is saved." : "The meeting is planned, and the board has an email."
    );
    if (ok) onDone();
    return ok;
  };
  const start = meeting ? toLocal(meeting.startsAt) : "";
  return (
    <ActForm label={meeting ? "Save" : "Plan it and email the board"} reset={false} onSend={send}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1"><label htmlFor={`title-${key}`} className={labelClass}>Title</label><input id={`title-${key}`} name="title" required maxLength={120} defaultValue={meeting?.title ?? "Board meeting"} className={inputClass} /></div>
        <div><label htmlFor={`day-${key}`} className={labelClass}>Day</label><input id={`day-${key}`} name="day" type="date" required defaultValue={start.slice(0, 10)} className={inputClass} /></div>
        <div><label htmlFor={`from-${key}`} className={labelClass}>From</label><input id={`from-${key}`} name="from" type="time" required defaultValue={start.slice(11)} className={inputClass} /></div>
        <div><label htmlFor={`until-${key}`} className={labelClass}>Until</label><input id={`until-${key}`} name="until" type="time" required defaultValue={meeting ? toLocal(meeting.endsAt).slice(11) : ""} className={inputClass} /></div>
      </div>
      <div><label htmlFor={`place-${key}`} className={labelClass}>Place, or the link to join online</label><input id={`place-${key}`} name="place" maxLength={300} defaultValue={meeting?.place ?? ""} className={inputClass} /></div>
      <fieldset>
        <legend className={labelClass}>Agenda</legend>
        <div className="grid gap-3">
          {agenda.map((row, index) => {
            const set = (patch: Partial<AgendaItem>) => setAgenda(agenda.map((r, i) => (i === index ? { ...r, ...patch } : r)));
            return (
              <div key={index} className="grid grid-cols-[7rem_1fr] gap-2 sm:grid-cols-[7rem_2fr_1fr]">
                <input type="time" aria-label={`Time of point ${index + 1}`} value={row.time} onChange={(e) => set({ time: e.target.value })} className={inputClass} />
                <input aria-label={`Point ${index + 1}`} placeholder="What we talk about" maxLength={160} value={row.item} onChange={(e) => set({ item: e.target.value })} className={inputClass} />
                <input aria-label={`Who leads point ${index + 1}`} placeholder="Who leads" maxLength={80} value={row.who} onChange={(e) => set({ who: e.target.value })} className={`${inputClass} max-sm:col-start-2`} />
              </div>
            );
          })}
        </div>
        {agenda.length < 20 && <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-navy underline underline-offset-4" onClick={() => setAgenda([...agenda, { time: "", item: "", who: "" }])}>Add a point</button>}
      </fieldset>
      {past && (
        <fieldset>
          <legend className={labelClass}>What was agreed</legend>
          <div className="grid gap-3">
            {agreed.map((row, index) => {
              const set = (patch: Partial<AgreedItem>) => setAgreed(agreed.map((r, i) => (i === index ? { ...r, ...patch } : r)));
              return (
                <div key={index} className="grid gap-2 sm:grid-cols-[2fr_1fr_auto] sm:items-center">
                  <input aria-label={`Agreed point ${index + 1}`} placeholder="What will be done" maxLength={300} value={row.text} onChange={(e) => set({ text: e.target.value })} className={inputClass} />
                  <input aria-label={`Who does point ${index + 1}`} placeholder="Who does it" maxLength={80} value={row.owner} onChange={(e) => set({ owner: e.target.value })} className={inputClass} />
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={row.done} onChange={(e) => set({ done: e.target.checked })} className="h-5 w-5 accent-[#0d2655]" />Done</label>
                </div>
              );
            })}
          </div>
          {agreed.length < 30 && <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-navy underline underline-offset-4" onClick={() => setAgreed([...agreed, { text: "", owner: "", done: false }])}>Add another</button>}
        </fieldset>
      )}
      <button type="button" onClick={onDone} className="min-h-11 w-fit text-sm font-semibold text-slate-700 underline underline-offset-4">Close without saving</button>
    </ActForm>
  );
}

function Papers({ data, act, finish }: { data: Data; act: Act; finish: (result: ActResult, done: string) => Promise<boolean> }) {
  const upload = async (form: FormData) => {
    const link = value(form, "for");
    form.delete("for");
    if (link.startsWith("m:")) form.set("meetingId", link.slice(2));
    if (link.startsWith("v:")) form.set("voteId", link.slice(2));
    return finish(await authFetch("/api/admin/board/papers", { method: "POST", body: form }).then((res) => res.json()).catch(() => null), "The board can read the paper now.");
  };
  const place = (paper: Paper) => data.meetings.find((m) => m.id === paper.meetingId)?.title ?? data.votes.find((v) => v.id === paper.voteId)?.question ?? "For everyone";
  return (
    <>
      <Card title="Add a paper">
        <ActForm label="Add paper" onSend={upload}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="paper-title" className={labelClass}>Title</label><input id="paper-title" name="title" required maxLength={160} placeholder="Budget for 2027" className={inputClass} /></div>
            <div>
              <label htmlFor="paper-for" className={labelClass}>It belongs to</label>
              <select id="paper-for" name="for" className={inputClass}>
                <option value="">No meeting or vote</option>
                {data.meetings.filter((m) => !m.cancelled).map((m) => <option key={m.id} value={`m:${m.id}`}>{m.title}, {shortDay(m.startsAt)}</option>)}
                {data.votes.map((v) => <option key={v.id} value={`v:${v.id}`}>Vote: {v.question}</option>)}
              </select>
            </div>
          </div>
          <div><label htmlFor="paper-file" className={labelClass}>PDF, up to 4 MB</label><input id="paper-file" name="file" type="file" accept="application/pdf" required className={`${inputClass} py-2`} /></div>
        </ActForm>
      </Card>
      {data.papers.length > 0 && (
        <Card title="Papers">
          <ul className="divide-y divide-slate-200">
            {data.papers.map((paper) => (
              <li key={paper.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-base font-semibold text-slate-900 [overflow-wrap:anywhere]">{paper.title}</p>
                  <p className="text-sm text-slate-600">{place(paper)}. Read by {paper.readBy.length} of {data.advisors.length}.</p>
                </div>
                <div className="flex gap-2">
                  <a href={`/api/board/papers/${paper.id}`} target="_blank" rel="noreferrer" className={buttonSecondary}>Open</a>
                  <button type="button" className={buttonDanger} onClick={() => window.confirm(`Delete "${paper.title}"? This can't be undone.`) && void act({ action: "removePaper", id: paper.id }, "The paper is deleted.")}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Note({ data, act }: { data: Data; act: Act }) {
  const [steps, setSteps] = useState<string[]>(() => [...(data.update?.planSteps ?? []), "", "", "", "", ""].slice(0, 5));
  const [at, setAt] = useState(data.update?.planAt ?? 1);
  return (
    <Card title="Note to the board">
      <p className="mb-4 text-sm text-slate-600">It shows on the board&apos;s first page with your name, and replaces the note before it{data.update ? ` of ${shortDay(data.update.createdAt)}` : ""}.</p>
      <ActForm
        label="Publish"
        reset={false}
        onSend={(form) => {
          const filled = steps.map((step, index) => ({ step: step.trim(), index })).filter((row) => row.step);
          return act({ action: "update", body: value(form, "body"), planSteps: filled.map((row) => row.step), planAt: Math.max(1, filled.findIndex((row) => row.index === at - 1) + 1) }, "The board can read your note now.");
        }}
      >
        <div><label htmlFor="note-body" className={labelClass}>What should the board know?</label><textarea id="note-body" name="body" rows={6} required maxLength={2000} defaultValue={data.update?.body ?? ""} className={textarea} /></div>
        <fieldset>
          <legend className={labelClass}>Steps of our plan (optional, up to 5 short words)</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {steps.map((step, index) => (
              <div key={index} className="rounded-xl border border-slate-200 p-2.5">
                <input aria-label={`Step ${index + 1}`} maxLength={24} value={step} onChange={(e) => setSteps(steps.map((s, i) => (i === index ? e.target.value : s)))} placeholder={["Trust", "Messages", "New look", "Live bus", "Everywhere"][index]} className={inputClass} />
                <label className="mt-1 flex min-h-11 items-center gap-2 text-sm text-slate-700"><input type="radio" name="planAt" checked={at === index + 1} onChange={() => setAt(index + 1)} className="h-5 w-5 accent-[#0d2655]" />We are here</label>
              </div>
            ))}
          </div>
        </fieldset>
      </ActForm>
    </Card>
  );
}

function Tests({ data, act }: { data: Data; act: Act }) {
  return (
    <>
      <Card title="Left out of the board's numbers">
        <p className="text-sm text-slate-600">Bookings made before {fullDay(`${BOARD_COUNTS_FROM}T10:00:00Z`)} are never counted. Companies and bookings you mark as tests here are not counted either.</p>
      </Card>
      <Card title="Bus companies">
        <ul className="divide-y divide-slate-200">
          {data.companies.map((company) => (
            <li key={company.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <p className="flex items-center gap-2 text-base font-semibold text-slate-900">{company.name}{company.isTest && <Pill tone="orange">Test</Pill>}</p>
              <button type="button" className={buttonSecondary} onClick={() => void act({ action: "testCompany", id: company.id, isTest: !company.isTest }, company.isTest ? `${company.name} is counted again.` : `${company.name} is marked as a test.`)}>{company.isTest ? "Count it" : "Mark as test"}</button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Test bookings">
        <ActForm label="Mark as test" onSend={(form) => act({ action: "testBooking", bookingId: value(form, "bookingId"), isTest: true }, "The booking is marked as a test.")}>
          <div className="max-w-sm"><label htmlFor="bookingId" className={labelClass}>Booking number</label><input id="bookingId" name="bookingId" required maxLength={40} className={inputClass} /></div>
        </ActForm>
        {data.testBookings.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-200">
            {data.testBookings.map((booking) => (
              <li key={booking.bookingId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p className="text-sm text-slate-700"><b className="text-slate-900">{booking.bookingId}</b> {booking.name}</p>
                <button type="button" className={buttonSecondary} onClick={() => void act({ action: "testBooking", bookingId: booking.bookingId, isTest: false }, "The booking is counted again.")}>Count it</button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
