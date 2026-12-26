"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { authFetch } from "@/lib/auth";
import { BOARD_COUNTS_FROM, fullDay, shortDay } from "@/lib/board";
import { fullMonth, kwacha, MOST_COSTS, sendDay, USUAL_COSTS, type MonthCost } from "@/lib/boardReport";
import { buttonPrimary, buttonSecondary, Card, inputClass, labelClass, Notice, Pill } from "@/app/operator/_components/portal/ui";

type Reports = {
  advisorCount: number;
  waiting: { month: string; headline: string | null; onHold: boolean; comment: string; commentBy: string | null } | null;
  next: { month: string; readyOn: string; sendsOn: string };
  costs: { month: string; costs: MonthCost[]; sent: boolean }[];
  sent: { month: string; sentAt: string; emailed: number; openedBy: number }[];
};
type Send = (body: Record<string, unknown>, done: string) => Promise<boolean>;

const day = (date: string) => fullDay(`${date}T10:00:00Z`);
const FILES = [["report.pdf", "Full report (PDF)"], ["financial.xlsx", "Financial (Excel)"], ["progress.xlsx", "Progress (Excel)"]];

function Files({ month }: { month: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {FILES.map(([file, label]) => <a key={file} href={`/api/board/reports/${month}/${file}`} target={file.endsWith("pdf") ? "_blank" : undefined} rel="noreferrer" aria-label={`${label}, ${fullMonth(month)}`} className={buttonSecondary}>{label}</a>)}
    </div>
  );
}

export default function ReportsTab() {
  const [data, setData] = useState<Reports | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    const result = await authFetch("/api/admin/board/reports").then((res) => res.json()).catch(() => null);
    if (result?.success) setData(result);
    else setMessage({ tone: "error", text: result?.error ?? "Couldn't reach the server. Try again." });
  }, []);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(first);
  }, [load]);

  const send: Send = async (body, done) => {
    setBusy(true);
    const result = await authFetch("/api/admin/board/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((res) => res.json()).catch(() => null);
    const unsent = result?.success && result.emailed === 0 && (data?.advisorCount ?? 0) > 0;
    setMessage(unsent ? { tone: "error", text: "The board can see the report, but the email did not go out. Please tell them yourself." } : result?.success ? { tone: "success", text: done } : { tone: "error", text: result?.error ?? "That didn't work. Try again." });
    if (result?.success) await load();
    setBusy(false);
    return Boolean(result?.success);
  };

  if (!data) return message ? <Notice tone={message.tone}>{message.text}</Notice> : <div role="status" aria-label="Loading the reports" className="h-64 animate-pulse rounded-2xl bg-slate-200" />;
  const { waiting, next } = data;
  const late = waiting ? Date.parse(`${sendDay(waiting.month)}T12:00:00Z`) < now : false;
  return (
    <>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {waiting ? (
        <Card title={`${fullMonth(waiting.month)} report`} action={<Pill tone={waiting.onHold ? "red" : "orange"}>{waiting.onHold ? "On hold" : late ? "Goes at the next run" : `Goes to the board on ${shortDay(`${next.sendsOn}T10:00:00Z`)}`}</Pill>}>
          <p className="text-sm text-slate-700">{waiting.headline ? `${waiting.headline}. ` : ""}{waiting.onHold ? "It stays here until you send it." : "Check it, add your comment and the costs, and it goes by itself."}</p>
          <div className="mt-4"><Files month={waiting.month} /></div>
          <CommentForm key={`${waiting.month}-${waiting.comment}`} waiting={waiting} send={send} busy={busy} />
          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
            <button type="button" disabled={busy} className={buttonPrimary} onClick={() => window.confirm(`Send the ${fullMonth(waiting.month)} report to the board now? It can't be changed after that.`) && void send({ action: "send", month: waiting.month }, "The board has the report.")}>Send it now</button>
            <button type="button" disabled={busy} className={buttonSecondary} onClick={() => void send({ action: "hold", month: waiting.month, onHold: !waiting.onHold }, waiting.onHold ? "It goes to the board by itself again." : "It is on hold. It stays here until you send it.")}>{waiting.onHold ? "Let it go by itself" : "Put it on hold"}</button>
          </div>
        </Card>
      ) : (
        <Card title={`Next: ${fullMonth(next.month)}`}>
          <p className="text-sm text-slate-700">You can check it from {day(next.readyOn)}. It goes to the board by itself on {day(next.sendsOn)}.</p>
        </Card>
      )}
      {data.costs.length > 0 ? <Costs months={data.costs} first={waiting?.month} send={send} busy={busy} /> : <Card title="Costs of the month"><p className="text-sm text-slate-700">You can type these in from {day(BOARD_COUNTS_FROM)}: SMS, internet, marketing and anything else you pay for.</p></Card>}
      {data.sent.length > 0 && (
        <Card title="Sent to the board">
          <ul className="divide-y divide-slate-200">
            {data.sent.map((report) => (
              <li key={report.month} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-base font-semibold text-slate-900">{fullMonth(report.month)}</p>
                  <p className="text-sm text-slate-600">Sent {shortDay(report.sentAt)} to {report.emailed} by email. Opened by {report.openedBy} of {data.advisorCount}.</p>
                </div>
                <Files month={report.month} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function CommentForm({ waiting, send, busy }: { waiting: NonNullable<Reports["waiting"]>; send: Send; busy: boolean }) {
  const [text, setText] = useState(waiting.comment);
  return (
    <form className="mt-5 grid gap-3" onSubmit={(event) => { event.preventDefault(); void send({ action: "comment", month: waiting.month, comment: text }, text.trim() ? "Your comment is in the report." : "The comment is taken out."); }}>
      <div>
        <label htmlFor="report-comment" className={labelClass}>Your comment in the report (optional, up to 600 letters)</label>
        <textarea id="report-comment" rows={4} maxLength={600} value={text} onChange={(event) => setText(event.target.value)} placeholder="What went well, what was hard, and what you will do next month." className={`${inputClass} py-2.5`} />
        {waiting.commentBy && <p className="mt-1 text-sm text-slate-600">Written by {waiting.commentBy}.</p>}
      </div>
      <div><button type="submit" disabled={busy || text.trim() === waiting.comment} className={buttonSecondary}>Save comment</button></div>
    </form>
  );
}

function Costs({ months, first, send, busy }: { months: Reports["costs"]; first?: string; send: Send; busy: boolean }) {
  const [month, setMonth] = useState(first ?? months[0].month);
  const chosen = months.find((m) => m.month === month) ?? months[0];
  return (
    <Card title="Costs of the month">
      <p className="mb-4 text-sm text-slate-700">With these, the report shows what is really left. Without them it says the costs are missing.</p>
      <div className="mb-4 max-w-xs">
        <label htmlFor="cost-month" className={labelClass}>Month</label>
        <select id="cost-month" value={chosen.month} onChange={(event) => setMonth(event.target.value)} className={inputClass}>
          {months.map((m) => <option key={m.month} value={m.month}>{fullMonth(m.month)}{m.costs.length ? "" : ", nothing yet"}</option>)}
        </select>
      </div>
      <CostForm key={`${chosen.month}-${JSON.stringify(chosen.costs)}`} chosen={chosen} send={send} busy={busy} />
    </Card>
  );
}

function CostForm({ chosen, send, busy }: { chosen: Reports["costs"][number]; send: Send; busy: boolean }) {
  const [rows, setRows] = useState<{ name: string; amount: string }[]>(() => (chosen.costs.length ? chosen.costs.map((c) => ({ name: c.name, amount: String(c.amount) })) : USUAL_COSTS.map((name) => ({ name, amount: "" }))));
  const set = (index: number, patch: Partial<{ name: string; amount: string }>) => setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const total = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const save = (event: FormEvent) => {
    event.preventDefault();
    void send({ action: "costs", month: chosen.month, costs: rows.filter((row) => row.name.trim() && row.amount !== "").map((row) => ({ name: row.name, amount: Number(row.amount) })) }, `The costs of ${fullMonth(chosen.month)} are saved.`);
  };
  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <div aria-hidden="true" className="grid grid-cols-[1fr_7rem] gap-2 text-sm font-semibold text-slate-700 sm:grid-cols-[1fr_12rem]"><span>What we paid for</span><span>Amount, MWK</span></div>
        {rows.map((row, index) => (
          <div key={index} className="grid grid-cols-[1fr_7rem] gap-2 sm:grid-cols-[1fr_12rem]">
            <input aria-label={`Cost ${index + 1}: what we paid for`} maxLength={60} value={row.name} onChange={(event) => set(index, { name: event.target.value })} placeholder="Office rent" className={inputClass} />
            <input aria-label={`Cost ${index + 1}: amount in MWK`} type="number" inputMode="numeric" min={0} max={1_000_000_000} step={1} value={row.amount} onChange={(event) => set(index, { amount: event.target.value })} placeholder="0" className={inputClass} />
          </div>
        ))}
      </div>
      {rows.length < MOST_COSTS && <div><button type="button" onClick={() => setRows([...rows, { name: "", amount: "" }])} className="min-h-11 text-sm font-semibold text-navy underline underline-offset-4">Add another cost</button></div>}
      <p className="text-base text-slate-900">Total: <b>{kwacha(total)}</b></p>
      {chosen.sent && <p className="text-sm text-slate-600">The {fullMonth(chosen.month)} report has already gone, so it stays as it is. A change here shows in later reports.</p>}
      <div><button type="submit" disabled={busy} className={buttonPrimary}>Save costs</button></div>
    </form>
  );
}
