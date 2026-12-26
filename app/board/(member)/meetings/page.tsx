"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { panel, panelTitle, primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { clock, fullDay, shortDay, type BoardMeeting } from "@/lib/board";
import { useBoard } from "../../_components/BoardProvider";
import { BoardNotice, BoardShell, Columns, Empty, PaperLink, Pill } from "../../_components/pieces";

export default function MeetingsPage() {
  const { board } = useBoard();
  const [now] = useState(() => Date.now());
  const coming = board.meetings.filter((m) => !m.cancelled && Date.parse(m.endsAt) > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = board.meetings.filter((m) => !m.cancelled && Date.parse(m.endsAt) <= now);
  const [next, ...later] = coming;
  const agreed = past.find((m) => m.agreed.length > 0);
  // Papers for the next meeting first, then those that belong to no meeting or vote.
  const papers = board.papers.filter((p) => !p.voteId && (!p.meetingId || p.meetingId === next?.id)).sort((a, b) => Number(Boolean(b.meetingId)) - Number(Boolean(a.meetingId)));
  const older = board.papers.filter((p) => p.meetingId && p.meetingId !== next?.id);

  return (
    <BoardShell active="meetings" title="Meetings" subtitle={next ? `Next: ${shortDay(next.startsAt)}, ${clock(next.startsAt)}` : "No meeting is planned yet"}>
      <Columns>
        {[
          <div key="main" className="contents">
            {next ? <NextMeeting meeting={next} advisorCount={board.advisorCount} /> : <Empty title="No meeting is planned yet">When the founders plan one, the day, the agenda and the papers show here and you get an email.</Empty>}
            {later.length > 0 && (
              <section className={panel}>
                <h2 className={panelTitle}>Later</h2>
                <ul className="mt-1 divide-y divide-[#e6ebf3]">
                  {later.map((m) => <li key={m.id} className="py-3"><p className="text-base font-bold">{m.title}</p><p className="text-[15px] text-slate-text">{shortDay(m.startsAt)}, {clock(m.startsAt)} to {clock(m.endsAt)}</p></li>)}
                </ul>
              </section>
            )}
          </div>,
          <div key="side" className="contents">
            <section className={panel}>
              <h2 className={panelTitle}>Papers to read</h2>
              {papers.length ? <div className="mt-3 grid gap-2">{papers.map((paper) => <PaperLink key={paper.id} paper={paper} />)}</div> : <p className="mt-1.5 text-[15px] text-slate-text">No papers yet.</p>}
              {older.length > 0 && (
                <details className="mt-3">
                  <summary className="min-h-11 cursor-pointer content-center text-[15px] font-bold text-navy">Papers from earlier meetings</summary>
                  <div className="mt-2 grid gap-2">{older.map((paper) => <PaperLink key={paper.id} paper={paper} />)}</div>
                </details>
              )}
            </section>
            {agreed && (
              <section className={panel}>
                <h2 className={panelTitle}>What we agreed last time</h2>
                <p className="text-sm text-slate-text">Meeting of {shortDay(agreed.startsAt)}</p>
                <ul className="mt-3 grid gap-3">
                  {agreed.agreed.map((item) => (
                    <li key={item.text} className="flex gap-3">
                      <span aria-hidden="true" className={`mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full ${item.done ? "bg-[#0f6b38] text-white" : "border-2 border-[#8da2c2]"}`}>{item.done && <Check size={14} strokeWidth={3} />}</span>
                      <div><p className="text-base leading-snug">{item.text}</p><p className="text-sm text-slate-text">{[item.owner, item.done ? "done" : "not done yet"].filter(Boolean).join(", ")}</p></div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>,
        ]}
      </Columns>
    </BoardShell>
  );
}

function NextMeeting({ meeting, advisorCount }: { meeting: BoardMeeting; advisorCount: number }) {
  const { act } = useBoard();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reply = async (coming: boolean) => {
    setBusy(true);
    setError((await act({ action: "reply", meetingId: meeting.id, coming })) ?? "");
    setBusy(false);
  };
  const link = meeting.place?.match(/https:\/\/\S+/)?.[0];
  const place = link ? meeting.place!.replace(link, "").trim() : meeting.place;
  return (
    <section className={panel}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[22px] font-extrabold leading-tight text-navy">{meeting.title}</h2>
        {meeting.myReply !== null && <Pill tone={meeting.myReply ? "good" : "plain"}>{meeting.myReply ? "You are coming" : "You can't come"}</Pill>}
      </div>
      <p className="mt-1.5 text-base leading-relaxed">{fullDay(meeting.startsAt)}, {clock(meeting.startsAt)} to {clock(meeting.endsAt)}</p>
      {place && <p className="text-base leading-relaxed text-[#43566a] [overflow-wrap:anywhere]">{place}</p>}
      {link && <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-base font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">Join online</a>}
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        <button type="button" disabled={busy || meeting.myReply === true} onClick={() => void reply(true)} className={primaryButton}>I will be there</button>
        <button type="button" disabled={busy || meeting.myReply === false} onClick={() => void reply(false)} className={secondaryButton}>I can&apos;t come</button>
      </div>
      {error && <div className="mt-4"><BoardNotice tone="bad">{error}</BoardNotice></div>}
      <p className="mt-3 text-sm text-slate-text">{meeting.comingCount} of {advisorCount} advisors {meeting.comingCount === 1 ? "is" : "are"} coming.</p>
      {meeting.agenda.length > 0 && (
        <>
          <h3 className="mt-5 text-base font-extrabold">Agenda</h3>
          <ol className="mt-1 divide-y divide-[#e6ebf3]">
            {meeting.agenda.map((row, index) => (
              <li key={index} className="flex gap-4 py-2.5">
                <span className="w-12 flex-none text-base font-extrabold text-navy">{row.time}</span>
                <div><p className="text-base font-bold leading-snug">{row.item}</p>{row.who && <p className="text-sm text-slate-text">{row.who}</p>}</div>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
