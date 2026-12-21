"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { Composer, MessageList, sendMessage, type Subject, type ThreadMessage } from "./MessageThread";
import { Notice, PageHeading } from "./ui";

/**
 * The operator's conversation with the Travel with Hawkins team. Approvals
 * and requests for changes appear here too. Checks for new messages every
 * 15 seconds while open.
 */
export default function MessagesTab({ subject, onClearSubject, onRead }: { subject: Subject | null; onClearSubject: () => void; onRead: () => void }) {
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await authFetch("/api/operators/messages");
      const result = await response.json();
      if (result.success) {
        setMessages(result.messages);
        setError("");
        onRead();
      } else setError(result.error || "Couldn't load messages");
    } catch {
      setError("Couldn't reach the server. Check your connection.");
    } finally {
      setLoaded(true);
    }
  }, [onRead]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeading title="Messages" subtitle="Talk to the Travel with Hawkins team. Approvals and requests for changes show here too." />
      {error && <Notice tone="error">{error}</Notice>}
      <section className="flex h-[calc(100dvh-15rem)] min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#F8FAFC] lg:h-[calc(100dvh-12rem)]">
        <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-5">
          {!loaded ? (
            <p className="py-10 text-center text-sm text-slate-500">Loading messages…</p>
          ) : (
            <MessageList
              messages={messages}
              own="operator"
              emptyText="No messages yet. Ask us anything about your routes, buses, trips or payouts. We usually reply within a few hours."
            />
          )}
        </div>
        <Composer
          subject={subject}
          onClearSubject={onClearSubject}
          placeholder="Write a message"
          onSend={async (body, file, about) => {
            const problem = await sendMessage(authFetch, "/api/operators/messages", body, file, about);
            if (!problem) await load();
            return problem;
          }}
        />
      </section>
    </div>
  );
}
