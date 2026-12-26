"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, Send } from "lucide-react";
import { getCurrentUser, authFetch } from "@/lib/auth";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import { Say, Waiting } from "./look";

const POLL_INTERVAL_MS = 15000;

type ConversationItem = {
  conversation_id: string;
  last_read_at?: string | null;
  communication_conversations?: {
    id: string;
    title?: string | null;
    conversation_type?: string | null;
    updated_at?: string | null;
  } | null;
};

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  message: string;
  priority?: string;
  created_at?: string;
  read_at?: string | null;
};

type AnnouncementItem = {
  id: string;
  title: string;
  body: string;
  pinned?: boolean;
  published_at?: string | null;
};

type ThreadMessage = {
  id: string;
  sender_id: string | null;
  sender_name: string;
  sender_role?: string | null;
  body: string | null;
  created_at?: string;
};

function isUnread(conversation: ConversationItem) {
  const updatedAt = conversation.communication_conversations?.updated_at;
  if (!updatedAt) return false;
  if (!conversation.last_read_at) return true;
  return new Date(updatedAt).getTime() > new Date(conversation.last_read_at).getTime();
}

function timeAgo(iso?: string) {
  if (!iso) return "";
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString();
}

/** Conversations with our team, and news from us. Used in every account that has messages. */
export default function MessagesPanel({ about, example, news, tickets, onUnread }: {
  /** What this person might ask about, for the empty list. */
  about: string;
  example: { subject: string; message: string };
  /** What the news is about, when there is none. */
  news: string;
  /** Older requests kept outside the conversations. */
  tickets?: { count: number; list: ReactNode };
  onUnread?: (count: number) => void;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [tab, setTab] = useState<"messages" | "notifications" | "tickets">("messages");
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [search, setSearch] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<ThreadMessage[]>([]);
  const [threadTitle, setThreadTitle] = useState("");
  const [threadLoading, setThreadLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const [composing, setComposing] = useState(false);
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeSending, setComposeSending] = useState(false);
  const [composeError, setComposeError] = useState("");

  const unreadCount = notifications.filter((item) => !item.read_at).length;

  const loadCommunications = async () => {
    const res = await authFetch("/api/communications");
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success) return;
    const rawConversations: ConversationItem[] = Array.isArray(data.conversations) ? data.conversations : [];
    const dedupedConversations = Array.from(new Map(rawConversations.map((c) => [c.conversation_id, c])).values());
    setConversations(dedupedConversations);
    setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
    setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
  };

  useEffect(() => {
    const init = async () => {
      try {
        const currentUser = await getCurrentUser();
        if (currentUser) setUserId(currentUser.id);
        await loadCommunications();
      } catch (err) {
        setError(err instanceof Error ? err.message : "We could not load your messages");
      } finally {
        setLoading(false);
      }
    };
    const timer = window.setTimeout(() => void init(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!loading) onUnread?.(unreadCount);
  }, [loading, unreadCount, onUnread]);

  // Live-updates the open thread so an admin reply shows up without a
  // manual refresh — same polling pattern used in the shared
  // app/communication/conversations/[id]/page.tsx thread view.
  useEffect(() => {
    if (!selectedId) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await authFetch(`/api/communication/conversations/${selectedId}`);
        const data = await res.json();
        if (res.ok && data.success) {
          setThreadMessages(Array.isArray(data.messages) ? data.messages : []);
        }
      } catch {
        // silent — next poll will retry
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [selectedId]);

  const openConversation = async (conversationId: string) => {
    setComposing(false);
    setSelectedId(conversationId);
    setThreadLoading(true);
    try {
      const res = await authFetch(`/api/communication/conversations/${conversationId}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setThreadMessages(Array.isArray(data.messages) ? data.messages : []);
        setThreadTitle(data.conversation?.title || "Conversation");
        setConversations((current) =>
          current.map((c) => (c.conversation_id === conversationId ? { ...c, last_read_at: new Date().toISOString() } : c))
        );
      }
    } catch {
      setError("Unable to load conversation");
    } finally {
      setThreadLoading(false);
    }
  };

  const sendReply = async () => {
    if (!selectedId || !draft.trim()) return;
    setSending(true);
    try {
      const res = await authFetch(`/api/communication/conversations/${selectedId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: draft.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setDraft("");
        await openConversation(selectedId);
        await loadCommunications();
      } else {
        setError(data?.error || "Unable to send message");
      }
    } catch {
      setError("Unable to send message");
    } finally {
      setSending(false);
    }
  };

  const startCompose = () => {
    setSelectedId(null);
    setComposeError("");
    setComposing(true);
  };

  const sendNewMessage = async () => {
    if (!composeSubject.trim() || !composeBody.trim()) return;
    setComposeSending(true);
    setComposeError("");
    try {
      const res = await authFetch("/api/communication/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: composeSubject.trim(), body: composeBody.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.conversation?.id) {
        setComposing(false);
        setComposeSubject("");
        setComposeBody("");
        await loadCommunications();
        await openConversation(data.conversation.id);
      } else {
        setComposeError(data?.error || "Unable to send message");
      }
    } catch {
      setComposeError("Unable to send message");
    } finally {
      setComposeSending(false);
    }
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((current) => current.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)));
    try {
      await authFetch("/api/communication/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "read" }),
      });
    } catch {
      // non-fatal
    }
  };

  const markAllNotificationsRead = async () => {
    setNotifications((current) => current.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
    try {
      await authFetch("/api/communication/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
    } catch {
      // non-fatal
    }
  };

  const filteredConversations = useMemo(() => {
    const term = search.trim().toLowerCase();
    const sorted = [...conversations].sort((a, b) => {
      const aTime = a.communication_conversations?.updated_at || "";
      const bTime = b.communication_conversations?.updated_at || "";
      return bTime.localeCompare(aTime);
    });
    if (!term) return sorted;
    return sorted.filter((c) => (c.communication_conversations?.title || "").toLowerCase().includes(term));
  }, [conversations, search]);

  if (loading) return <Waiting>Loading your messages</Waiting>;

  const reading = Boolean(selectedId) || composing;
  const tabClass = (on: boolean) => `inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-2 text-[15px] font-bold transition sm:flex-none sm:px-5 ${on ? "bg-navy text-white" : "text-navy hover:bg-[#eef3fa]"}`;

  return (
    <>
      {error ? <div className="mb-4"><Say tone="bad">{error}</Say></div> : null}

      <div role="tablist" aria-label="Messages" className={`mb-4 gap-1 rounded-2xl bg-white p-1 shadow-[0_4px_14px_rgba(11,25,49,0.07)] sm:w-fit ${reading ? "hidden lg:flex" : "flex"}`}>
        <button type="button" role="tab" aria-selected={tab === "messages"} onClick={() => setTab("messages")} className={tabClass(tab === "messages")}>Conversations</button>
        <button type="button" role="tab" aria-selected={tab === "notifications"} onClick={() => setTab("notifications")} className={tabClass(tab === "notifications")}>
          News
          {unreadCount > 0 ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-orange px-1.5 text-[13px] text-navy-midnight">{unreadCount}<span className="sr-only"> new</span></span> : null}
        </button>
        {tickets && tickets.count > 0 ? <button type="button" role="tab" aria-selected={tab === "tickets"} onClick={() => setTab("tickets")} className={tabClass(tab === "tickets")}>Requests</button> : null}
      </div>

      {tab === "tickets" ? tickets?.list : tab === "messages" ? (
        <div className="grid overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)] lg:grid-cols-[340px_1fr]">
          <div className={`lg:border-r lg:border-[#e6ebf3] ${reading ? "hidden lg:block" : ""}`}>
            <div className="grid gap-3 p-4">
              <button type="button" onClick={startCompose} className={`${primaryButton} w-full`}>Write to us</button>
              {conversations.length > 5 && (
                <input aria-label="Search conversations" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" className={fieldInput} />
              )}
            </div>
            {filteredConversations.length === 0 ? (
              <p className="px-5 pb-8 pt-2 text-center text-[15px] leading-relaxed text-slate-text">{search ? "No conversation has those words." : `No conversations yet. ${about}`}</p>
            ) : (
              <ul className="divide-y divide-[#e6ebf3] border-t border-[#e6ebf3] lg:max-h-[60vh] lg:overflow-y-auto">
                {filteredConversations.map((conversation) => {
                  const unread = isUnread(conversation);
                  const active = selectedId === conversation.conversation_id;
                  return (
                    <li key={conversation.conversation_id}>
                      <button type="button" onClick={() => void openConversation(conversation.conversation_id)} aria-current={active || undefined} className={`flex min-h-16 w-full items-center gap-3 px-5 py-3 text-left transition ${active ? "bg-[#e4ecf7]" : "hover:bg-[#f4f8fd]"}`}>
                        <span aria-hidden="true" className={`h-2.5 w-2.5 flex-none rounded-full ${unread ? "bg-orange" : "bg-transparent"}`} />
                        <span className={`min-w-0 flex-1 truncate text-base ${unread ? "font-extrabold" : "font-semibold"}`}>
                          {conversation.communication_conversations?.title || "Conversation"}
                          {unread && <span className="sr-only">, new message</span>}
                        </span>
                        <span className="flex-none text-sm text-slate-text">{timeAgo(conversation.communication_conversations?.updated_at || undefined)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={`min-h-[60vh] flex-col ${reading ? "flex" : "hidden lg:flex"}`}>
            {composing ? (
              <form
                className="flex flex-1 flex-col"
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendNewMessage();
                }}
              >
                <ThreadHead title="Write to us" onBack={() => setComposing(false)} />
                <div className="flex-1 space-y-4 p-5">
                  {composeError ? <Say tone="bad">{composeError}</Say> : null}
                  <div>
                    <label htmlFor="subject" className={fieldLabel}>What is it about?</label>
                    <input id="subject" value={composeSubject} onChange={(e) => setComposeSubject(e.target.value)} placeholder={example.subject} className={fieldInput} />
                  </div>
                  <div>
                    <label htmlFor="message" className={fieldLabel}>Your message</label>
                    <textarea id="message" value={composeBody} onChange={(e) => setComposeBody(e.target.value)} rows={6} placeholder={example.message} className={fieldInput} />
                  </div>
                  <button type="submit" disabled={composeSending || !composeSubject.trim() || !composeBody.trim()} className={`${primaryButton} w-full sm:w-auto`}>{composeSending ? "Sending" : "Send message"}</button>
                </div>
              </form>
            ) : !selectedId ? (
              <div className="grid flex-1 place-items-center p-8 text-center">
                <p className="max-w-xs text-[15px] leading-relaxed text-slate-text">Choose a conversation to read it, or write to us.</p>
              </div>
            ) : (
              <>
                <ThreadHead title={threadTitle} onBack={() => setSelectedId(null)} />
                <div className="flex-1 space-y-3 p-4 sm:p-5 lg:max-h-[55vh] lg:overflow-y-auto" aria-busy={threadLoading}>
                  {threadLoading ? (
                    <p role="status" className="py-10 text-center text-[15px] text-slate-text">Loading</p>
                  ) : threadMessages.length === 0 ? (
                    <p className="py-10 text-center text-[15px] text-slate-text">No messages yet.</p>
                  ) : (
                    threadMessages.map((msg) => {
                      const isMine = msg.sender_id === userId;
                      return (
                        <div key={msg.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-base leading-snug sm:max-w-[75%] ${isMine ? "rounded-br-md bg-navy text-white" : "rounded-bl-md bg-[#e9eff8]"}`}>
                            {!isMine ? <p className="mb-0.5 text-sm font-bold text-navy">{msg.sender_name}</p> : null}
                            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{msg.body}</p>
                            <p className={`mt-1 text-[13px] ${isMine ? "text-white/80" : "text-slate-text"}`}>{timeAgo(msg.created_at)}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="flex items-end gap-2.5 border-t border-[#e6ebf3] p-3 sm:p-4">
                  <textarea
                    aria-label="Your reply"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void sendReply();
                      }
                    }}
                    rows={1}
                    placeholder="Write a reply"
                    className={`${fieldInput} resize-none`}
                  />
                  <button type="button" onClick={() => void sendReply()} disabled={sending || !draft.trim()} className="grid h-[50px] w-[50px] flex-none place-items-center rounded-xl bg-orange text-navy-midnight transition hover:bg-orange-bright focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-navy/40 disabled:opacity-60" aria-label="Send reply">
                    <Send size={20} aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:max-w-3xl">
          {announcements.map((item) => (
            <article key={item.id} className="rounded-[20px] bg-navy p-5 text-white sm:p-6">
              <h2 className="text-lg font-extrabold leading-tight">{item.title}</h2>
              <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-white/85">{item.body}</p>
            </article>
          ))}
          <section className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
            {notifications.length === 0 ? (
              <p className="p-8 text-center text-[15px] text-slate-text">No news yet. {news}</p>
            ) : (
              <>
                {unreadCount > 0 && (
                  <div className="flex items-center justify-between gap-3 border-b border-[#e6ebf3] px-5 py-1.5">
                    <p className="text-[15px] font-bold">{unreadCount} new</p>
                    <button type="button" onClick={() => void markAllNotificationsRead()} className="min-h-11 text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">Mark all as read</button>
                  </div>
                )}
                <ul className="divide-y divide-[#e6ebf3]">
                  {notifications.map((notification) => (
                    <li key={notification.id}>
                      <button type="button" onClick={() => !notification.read_at && void markNotificationRead(notification.id)} className={`flex w-full gap-3 px-5 py-4 text-left ${notification.read_at ? "cursor-default" : "hover:bg-[#f4f8fd]"}`}>
                        <span aria-hidden="true" className={`mt-2 h-2.5 w-2.5 flex-none rounded-full ${notification.read_at ? "bg-[#d5deea]" : "bg-orange"}`} />
                        <span className="min-w-0">
                          <span className="block text-base font-bold leading-snug">{notification.title}{!notification.read_at && <span className="sr-only">, new</span>}</span>
                          <span className="mt-0.5 block text-[15px] leading-relaxed text-[#43566a]">{notification.message}</span>
                          <span className="mt-1 block text-sm text-slate-text">{timeAgo(notification.created_at)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function ThreadHead({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex min-h-14 items-center gap-1 border-b border-[#e6ebf3] px-3 sm:px-5">
      <button type="button" onClick={onBack} aria-label="Back to conversations" className="grid h-11 w-11 flex-none place-items-center rounded-full text-navy hover:bg-[#eef3fa] lg:hidden">
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <h2 className="min-w-0 truncate text-lg font-extrabold text-navy">{title}</h2>
    </div>
  );
}
