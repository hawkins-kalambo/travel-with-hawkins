"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { Say, Waiting } from "./look";
import { Composer, MessageList, sendMessage, type Subject, type ThreadMessage } from "./MessageThread";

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
      } else setError(result.error || "We could not load your messages");
    } catch {
      setError("We could not reach the server. Check your connection.");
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
    <div className="mx-auto max-w-3xl">
      {error && <div className="mb-4"><Say tone="bad">{error}</Say></div>}
      {/* The chat fills the screen between the page's name and the menu. */}
      <section className="flex h-[calc(100dvh-15.5rem)] min-h-[400px] flex-col overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)] lg:h-[calc(100dvh-10.5rem)]">
        <div className="flex-1 overflow-y-auto bg-[#eef3fa] px-3 py-4 sm:px-5">
          {!loaded ? (
            <Waiting>Loading messages</Waiting>
          ) : (
            <MessageList messages={messages} own="operator" emptyText="Write to us about your routes, buses, trips or money. We answer here and by SMS." />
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
