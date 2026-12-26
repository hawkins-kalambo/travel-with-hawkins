"use client";

import { useState } from "react";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { CHOICES, clock, DECISIONS, shortDay, type BoardPaper, type BoardVote, type Choice, type Tally } from "@/lib/board";
import { useBoard } from "../../_components/BoardProvider";
import { BoardNotice, BoardShell, Columns, Empty, PaperLink, Pill } from "../../_components/pieces";

const NOTES: Record<Choice, string> = { for: "I support this", against: "I do not support this", abstain: "I have a personal interest in this" };

export default function VotesPage() {
  const { board } = useBoard();
  const open = board.votes.filter((vote) => vote.open).sort((a, b) => a.closesAt.localeCompare(b.closesAt));
  const closed = board.votes.filter((vote) => !vote.open);
  const mine = open.filter((vote) => !vote.myChoice).length;
  return (
    <BoardShell active="votes" title="Votes" subtitle={mine ? `${mine === 1 ? "One vote is" : `${mine} votes are`} open for you` : "Nothing is waiting for your vote"}>
      <div className="grid gap-4 lg:gap-6">
        {open.map((vote) => <OpenVote key={vote.id} vote={vote} papers={board.papers.filter((paper) => paper.voteId === vote.id)} />)}
        {board.votes.length === 0 && <Empty title="No votes yet">When the founders need the board&apos;s view on a big decision, the question shows here and you get an email.</Empty>}
        {closed.length > 0 && (
          <section className={panel}>
            <h2 className={panelTitle}>Earlier votes</h2>
            <ul className="mt-1 divide-y divide-[#e6ebf3]">
              {closed.map((vote) => (
                <li key={vote.id} className="py-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{vote.question}</p>
                    {vote.decision ? <Pill tone={vote.decision === "yes" ? "good" : "plain"}>{DECISIONS[vote.decision]}</Pill> : <Pill tone="wait">Founders to decide</Pill>}
                  </div>
                  <p className="mt-1 text-[15px] text-[#43566a]">{vote.result && counts(vote.result)}. Closed {shortDay(vote.closesAt)}.</p>
                  {vote.decisionNote && <p className="mt-2 rounded-xl bg-[#eef3fa] px-4 py-3 text-base leading-relaxed"><b className="block text-sm text-navy">What the founders decided</b>{vote.decisionNote}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </BoardShell>
  );
}

const counts = (result: Tally) => [`${result.for} for`, `${result.against} against`, ...(result.abstain ? [`${result.abstain} did not vote`] : [])].join(", ");

function OpenVote({ vote, papers }: { vote: BoardVote; papers: BoardPaper[] }) {
  const { act } = useBoard();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const points = [["What we gain", vote.gain], ["What it costs", vote.cost], ["The risk", vote.risk]].filter(([, value]) => value);
  const send = async () => {
    setBusy(true);
    setError((await act({ action: "vote", voteId: vote.id, choice, reason })) ?? "");
    setBusy(false);
  };
  return (
    <Columns>
      {[
        <section key="question" className={panel}>
          <Pill tone="wait">Closes {shortDay(vote.closesAt)}, {clock(vote.closesAt)}</Pill>
          <h2 className="mt-3 text-[23px] font-extrabold leading-tight tracking-[-0.015em] text-navy [overflow-wrap:anywhere] lg:text-[28px]">{vote.question}</h2>
          {points.length > 0 && (
            <dl className="mt-4 grid gap-3">
              {points.map(([label, value]) => (
                <div key={label}><dt className="text-base font-extrabold">{label}</dt><dd className="whitespace-pre-line text-base leading-relaxed text-[#43566a]">{value}</dd></div>
              ))}
            </dl>
          )}
          {papers.length > 0 && <div className="mt-5 grid gap-2">{papers.map((paper) => <PaperLink key={paper.id} paper={paper} />)}</div>}
        </section>,
        vote.myChoice ? (
          <section key="done" className={panel}>
            <h2 className={panelTitle}>You voted: {CHOICES[vote.myChoice]}</h2>
            {vote.myReason && <p className="mt-1.5 whitespace-pre-line text-base leading-relaxed text-[#43566a]">{vote.myReason}</p>}
            {vote.result && <Result result={vote.result} />}
            <p className="mt-4 text-sm leading-relaxed text-slate-text">{vote.votedCount} of {vote.advisorCount} advisors have voted. The board advises, and the founders make the final decision.</p>
          </section>
        ) : (
          <form
            key="form"
            className={panel}
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <fieldset>
              <legend className={panelTitle}>Your vote</legend>
              <div className="mt-3 grid gap-2.5">
                {(Object.keys(CHOICES) as Choice[]).map((key) => (
                  <label key={key} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border-[1.5px] border-[#b9c5d8] px-4 py-2 transition has-checked:border-navy has-checked:bg-[#eef3fa] has-focus-visible:ring-4 has-focus-visible:ring-orange/40">
                    <input type="radio" name={`vote-${vote.id}`} checked={choice === key} onChange={() => setChoice(key)} className="h-5 w-5 flex-none accent-[#0d2655]" />
                    <span><span className="block text-base font-bold leading-snug">{CHOICES[key]}</span><span className="block text-sm text-slate-text">{NOTES[key]}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor={`reason-${vote.id}`} className={`${fieldLabel} mt-4`}>Your reason</label>
            <textarea id={`reason-${vote.id}`} rows={3} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} className={fieldInput} />
            {error && <div className="mt-4"><BoardNotice tone="bad">{error}</BoardNotice></div>}
            <button type="submit" disabled={!choice || busy} className={`${primaryButton} mt-4 w-full`}>{busy ? "Sending" : "Send my vote"}</button>
            <p className="mt-3 text-sm leading-relaxed text-slate-text">You can&apos;t change your vote after you send it. You see the result then. The founders see each vote and reason; other advisors see only the totals. {vote.votedCount} of {vote.advisorCount} advisors have voted.</p>
          </form>
        ),
      ]}
    </Columns>
  );
}

function Result({ result }: { result: Tally }) {
  const most = Math.max(1, result.for + result.against + result.abstain);
  return (
    <ul className="mt-4 grid gap-2.5" aria-label="Result so far">
      {(Object.keys(CHOICES) as Choice[]).map((key) => (
        <li key={key} className="text-[15px]">
          <p className="flex justify-between"><span>{key === "abstain" ? "Cannot vote" : CHOICES[key]}</span><b>{result[key]}</b></p>
          <div className="mt-1 h-3 overflow-hidden rounded-r bg-[#eef3fa]"><div className={`h-full rounded-r ${key === "for" ? "bg-navy" : key === "against" ? "bg-[#7d92b8]" : "bg-[#c3cfe1]"}`} style={{ width: `${(result[key] / most) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
