"use client";

import { useState } from "react";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { BOARD_AREAS, shortDay, type BoardAdvice, type BoardArea } from "@/lib/board";
import { useBoard } from "../../_components/BoardProvider";
import { BoardNotice, BoardShell, Columns, Empty, Pill } from "../../_components/pieces";

export default function AdvicePage() {
  const { board, act } = useBoard();
  const [area, setArea] = useState<BoardArea | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  const send = async () => {
    if (!area) return setMessage({ tone: "bad", text: "Choose which area it is about." });
    setBusy(true);
    const error = await act({ action: "advise", area, body });
    setBusy(false);
    if (error) return setMessage({ tone: "bad", text: error });
    setBody("");
    setArea(null);
    setMessage({ tone: "good", text: "Sent to the team. You get an email when they answer." });
  };

  return (
    <BoardShell active="advice" title="Advice" subtitle="What the board suggests, and what the team did">
      <Columns>
        {[
          <form
            key="form"
            className={panel}
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <h2 className={panelTitle}>Give advice</h2>
            <label htmlFor="advice" className={`${fieldLabel} mt-4`}>What should the team do?</label>
            <textarea id="advice" value={body} onChange={(event) => setBody(event.target.value)} maxLength={2000} rows={5} className={fieldInput} />
            <fieldset className="mt-4">
              <legend className={fieldLabel}>Which area?</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(BOARD_AREAS) as BoardArea[]).map((key) => (
                  <label key={key} className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-[#eef3fa] px-4 text-[15px] font-bold text-navy transition has-checked:bg-navy has-checked:text-white has-focus-visible:ring-4 has-focus-visible:ring-orange/40">
                    <input type="radio" name="area" className="sr-only" checked={area === key} onChange={() => setArea(key)} />
                    {BOARD_AREAS[key]}
                  </label>
                ))}
              </div>
            </fieldset>
            {message && <div className="mt-4"><BoardNotice tone={message.tone}>{message.text}</BoardNotice></div>}
            <button type="submit" disabled={busy || body.trim().length < 5} className={`${primaryButton} mt-5 w-full sm:w-auto`}>{busy ? "Sending" : "Send to the team"}</button>
            <p className="mt-3 text-sm text-slate-text">The team and the other advisors can read it.</p>
          </form>,
          <div key="list" className="contents">
            {board.advice.length === 0 ? <Empty title="No advice yet">Advice from every advisor shows here, with the team&apos;s answer.</Empty> : board.advice.map((item) => <AdviceCard key={item.id} item={item} />)}
          </div>,
        ]}
      </Columns>
    </BoardShell>
  );
}

const STATUS = { sent: { label: "Waiting for an answer", tone: "wait" }, replied: { label: "Answered", tone: "plain" }, done: { label: "Done", tone: "good" } } as const;

function AdviceCard({ item }: { item: BoardAdvice }) {
  const status = STATUS[item.status];
  return (
    <article className={panel}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[15px]">
        <span className="font-bold">{item.mine ? "You" : item.from}</span>
        <span className="text-slate-text">{shortDay(item.createdAt)}</span>
        <span className="ml-auto"><Pill tone={status.tone}>{status.label}</Pill></span>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-text">{BOARD_AREAS[item.area]}</p>
      <p className="mt-0.5 whitespace-pre-line text-base leading-relaxed [overflow-wrap:anywhere]">{item.body}</p>
      {item.reply && (
        <div className="mt-3 rounded-xl bg-[#eef3fa] px-4 py-3">
          <p className="text-sm font-bold text-navy">{item.repliedBy ?? "The team"} answered</p>
          <p className="mt-0.5 whitespace-pre-line text-base leading-relaxed [overflow-wrap:anywhere]">{item.reply}</p>
        </div>
      )}
    </article>
  );
}
