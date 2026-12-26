"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import MessagesPanel from "@/app/components/portal/MessagesPanel";
import { fieldInput } from "@/app/components/booking/styles";
import { Say, smallNavy, Tag, Waiting, type Tone } from "@/app/components/portal/look";
import { useTicketReplies } from "@/lib/hooks/useTicketReplies";
import { useAmbassador } from "../../_components/AmbassadorProvider";

type Ticket = { id: string; subject: string; status: string };
const STATE: Record<string, { tone: Tone; text: string }> = {
  resolved: { tone: "good", text: "Answered" },
  closed: { tone: "plain", text: "Closed" },
  in_progress: { tone: "wait", text: "We are on it" },
  assigned: { tone: "wait", text: "We are on it" },
};

/** Requests sent before messages became conversations. They can still be read and answered. */
function OldRequests({ tickets }: { tickets: Ticket[] }) {
  const { expandedTicketId, replies, repliesLoading, replyBody, setReplyBody, sendingReply, replyError, toggleTicket, sendReply } = useTicketReplies();
  return (
    <ul className="divide-y divide-[#e6ebf3] overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)] lg:max-w-3xl">
      {tickets.map((ticket) => {
        const open = expandedTicketId === ticket.id;
        const state = STATE[String(ticket.status).toLowerCase()] ?? { tone: "plain" as const, text: "Sent" };
        return (
          <li key={ticket.id}>
            <button type="button" aria-expanded={open} onClick={() => toggleTicket(ticket.id)} className="flex min-h-16 w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-[#f4f8fd]">
              <span className="min-w-0 text-base font-bold leading-snug [overflow-wrap:anywhere]">{ticket.subject}</span><Tag tone={state.tone}>{state.text}</Tag>
            </button>
            {open && (
              <div className="grid gap-3 px-5 pb-5">
                {repliesLoading ? <Waiting /> : replies.length === 0 ? <p className="text-[15px] text-slate-text">No replies yet.</p> : replies.map((reply) => (
                  <div key={reply.id} className="rounded-2xl bg-[#e9eff8] px-4 py-2.5"><p className="text-sm font-bold text-navy">{reply.profiles?.full_name || "Travel with Hawkins"}</p><p className="whitespace-pre-wrap text-base leading-snug [overflow-wrap:anywhere]">{reply.body}</p></div>
                ))}
                {replyError && <Say tone="bad">{replyError}</Say>}
                <textarea aria-label="Your reply" rows={2} value={replyBody} onChange={(event) => setReplyBody(event.target.value)} placeholder="Write a reply" className={fieldInput} />
                <button type="button" disabled={sendingReply || !replyBody.trim()} onClick={() => void sendReply(ticket.id)} className={`${smallNavy} justify-self-start`}>{sendingReply ? "Sending" : "Send reply"}</button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function AmbassadorMessagesPage() {
  const { setUnread } = useAmbassador();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      authFetch("/api/communications").then((response) => response.json()).then((body) => { if (Array.isArray(body?.tickets)) setTickets(body.tickets); }).catch(() => undefined);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <MessagesPanel
      about="Ask us about your money, your code or a booking."
      example={{ subject: "My commission", message: "Tell us the traveller's name or booking number." }}
      news="When somebody books, or we pay you, you see it here."
      tickets={{ count: tickets.length, list: <OldRequests tickets={tickets} /> }}
      onUnread={setUnread}
    />
  );
}
