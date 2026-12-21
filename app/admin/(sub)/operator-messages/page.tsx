"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/auth";
import { Composer, MessageList, sendMessage, type ThreadMessage } from "@/app/operator/_components/portal/MessageThread";
import { inputClass, Notice, Pill } from "@/app/operator/_components/portal/ui";

type ConversationItem = {
  operatorId: string;
  operatorName: string;
  lastMessageAt: string | null;
  preview: string | null;
  lastSenderKind: "operator" | "admin" | "system" | null;
  unread: number;
  assignedAdminId: string | null;
  assignedAdminName: string | null;
  resolved: boolean;
};
type ListResponse = {
  conversations: ConversationItem[];
  operators: { id: string; name: string }[];
  admins: { id: string; name: string }[];
};
type Thread = {
  operator: { id: string; name: string; contactName: string | null; contactPhone: string | null; status: string };
  assignedAdminId: string | null;
  resolved: boolean;
  messages: ThreadMessage[];
};
type Filter = "open" | "unread" | "mine" | "resolved";

function ago(iso: string | null): string {
  if (!iso) return "";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Blantyre" });
}

function readOperatorFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("operator");
}

/**
 * Admin: one conversation per operator. Assign a conversation to a team
 * member, mark it resolved, or start one with any operator. New messages
 * show within 15 seconds.
 */
export default function OperatorMessagesPage() {
  const [list, setList] = useState<ListResponse | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [filter, setFilter] = useState<Filter>("open");
  const [search, setSearch] = useState("");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const loadList = useCallback(async () => {
    try {
      const response = await authFetch("/api/admin/operator-messages");
      const result = await response.json();
      if (result.success) setList(result);
      else setError(result.error || "Couldn't load conversations");
    } catch {
      setError("Couldn't reach the server.");
    }
  }, []);

  const loadThread = useCallback(async (operatorId: string) => {
    try {
      const response = await authFetch(`/api/admin/operator-messages/${operatorId}`);
      const result = await response.json();
      if (result.success) {
        setThread(result);
        window.dispatchEvent(new Event("twh:operator-messages-read"));
      } else setError(result.error || "Couldn't load the conversation");
    } catch {
      setError("Couldn't reach the server.");
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => {
      setSelected(readOperatorFromUrl());
      void loadList();
      void authFetch("/api/profile")
        .then((r) => r.json() as Promise<{ profile?: { id?: string } }>)
        .then((b) => setMe(b.profile?.id ?? null))
        .catch(() => undefined);
    }, 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadList();
    }, 15_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [loadList]);

  useEffect(() => {
    if (!selected) return;
    const first = window.setTimeout(() => {
      setThread(null);
      void loadThread(selected);
    }, 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadThread(selected);
    }, 15_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [selected, loadThread]);

  const open = (operatorId: string | null) => {
    setSelected(operatorId);
    setStarting(false);
    const url = operatorId ? `/admin/operator-messages?operator=${operatorId}` : "/admin/operator-messages";
    window.history.replaceState(null, "", url);
  };

  const visible = useMemo(() => {
    const items = list?.conversations ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((c) => {
      if (q && !c.operatorName.toLowerCase().includes(q)) return false;
      if (filter === "unread") return c.unread > 0;
      if (filter === "mine") return c.assignedAdminId === me && !c.resolved;
      if (filter === "resolved") return c.resolved;
      return !c.resolved;
    });
  }, [list, filter, search, me]);

  const patch = async (change: { assignedAdminId?: string | null; resolved?: boolean }) => {
    if (!selected) return;
    const response = await authFetch(`/api/admin/operator-messages/${selected}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    });
    const result = await response.json().catch(() => ({}));
    if (!result.success) setError(result.error || "Couldn't save the change");
    await Promise.all([loadThread(selected), loadList()]);
  };

  const unreadTotal = (list?.conversations ?? []).reduce((a, c) => a + c.unread, 0);
  const selectedName = thread?.operator.name ?? list?.operators.find((o) => o.id === selected)?.name ?? "";

  const listPane = (
    <div className="flex h-full min-w-0 flex-col">
      <div className="space-y-3 border-b border-slate-200 p-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-slate-900">Operator messages</h1>
          <button type="button" onClick={() => { setStarting((v) => !v); }} className="text-sm font-semibold text-navy hover:underline">
            {starting ? "Cancel" : "New message"}
          </button>
        </div>
        {starting && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor="start-operator">Write to</label>
            <select id="start-operator" className={inputClass} defaultValue="" onChange={(e) => e.target.value && open(e.target.value)}>
              <option value="">Choose an operator</option>
              {(list?.operators ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        )}
        <input className={inputClass} placeholder="Search operators" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search operators" />
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Show">
          {([["open", "Open"], ["unread", `Unread${unreadTotal ? ` (${unreadTotal})` : ""}`], ["mine", "Mine"], ["resolved", "Resolved"]] as [Filter, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={`min-h-9 shrink-0 rounded-lg px-3 text-sm font-semibold ${filter === key ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <ul className="flex-1 overflow-y-auto">
        {!list ? (
          <li className="p-4 text-sm text-slate-500">Loading…</li>
        ) : visible.length === 0 ? (
          <li className="p-4 text-sm text-slate-500">
            {filter === "open" && !search ? "No open conversations. Operators' messages, and the updates you send them, appear here." : "Nothing here."}
          </li>
        ) : (
          visible.map((c) => (
            <li key={c.operatorId}>
              <button
                type="button"
                onClick={() => open(c.operatorId)}
                aria-current={selected === c.operatorId ? "true" : undefined}
                className={`w-full border-b border-slate-100 px-4 py-3 text-left transition ${selected === c.operatorId ? "bg-blue-50" : "hover:bg-slate-50"}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${c.unread ? "font-bold text-slate-900" : "font-semibold text-slate-800"}`}>{c.operatorName}</span>
                  <span className="shrink-0 text-xs text-slate-500">{ago(c.lastMessageAt)}</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <span className={`truncate text-sm ${c.unread ? "text-slate-800" : "text-slate-500"}`}>
                    {c.lastSenderKind === "admin" ? "You: " : c.lastSenderKind === "system" ? "Update: " : ""}
                    {c.preview}
                  </span>
                  {c.unread > 0 && <span className="shrink-0 rounded-full bg-orange px-2 py-0.5 text-[11px] font-bold text-navy">{c.unread}</span>}
                </div>
                {c.assignedAdminName && <p className="mt-1 text-xs text-slate-500">Assigned to {c.assignedAdminName}</p>}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );

  const threadPane = selected && (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
        <button type="button" onClick={() => open(null)} className="text-sm font-semibold text-navy lg:hidden" aria-label="Back to conversations">← Back</button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold text-slate-900">
            {selectedName || "Loading…"}
            {selected && <a href={`/admin/operators/${selected}`} className="ml-2 text-xs font-semibold text-navy hover:underline">Operator page</a>}
          </h2>
          {thread && (
            <p className="truncate text-xs text-slate-500">
              {[thread.operator.contactName, thread.operator.contactPhone].filter(Boolean).join(" · ")}
              {thread.operator.status !== "active" ? ` · ${thread.operator.status}` : ""}
            </p>
          )}
        </div>
        {thread && thread.messages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="assign">Assigned to</label>
            <select
              id="assign"
              className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
              value={thread.assignedAdminId ?? ""}
              onChange={(e) => void patch({ assignedAdminId: e.target.value || null })}
            >
              <option value="">Not assigned</option>
              {(list?.admins ?? []).map((a) => <option key={a.id} value={a.id}>{a.id === me ? `${a.name} (me)` : a.name}</option>)}
            </select>
            {thread.resolved ? (
              <Pill tone="green">Resolved</Pill>
            ) : (
              <button type="button" onClick={() => void patch({ resolved: true })} className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-navy hover:border-navy/40">
                Mark resolved
              </button>
            )}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-3 py-4 sm:px-5">
        {!thread ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
        ) : (
          <MessageList messages={thread.messages} own="admin" emptyText={`No messages with ${selectedName} yet. Write the first one below.`} />
        )}
      </div>
      <Composer
        subject={null}
        onClearSubject={() => undefined}
        placeholder="Write a message"
        onSend={async (body, file) => {
          const problem = await sendMessage(authFetch, `/api/admin/operator-messages/${selected}`, body, file, null);
          if (!problem) await Promise.all([loadThread(selected), loadList()]);
          return problem;
        }}
      />
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid h-[calc(100dvh-9rem)] min-h-[480px] overflow-hidden rounded-2xl border border-slate-200 bg-white lg:h-[calc(100dvh-6rem)] grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className={`${selected ? "hidden lg:block" : "block"} min-h-0 min-w-0 border-slate-200 lg:border-r`}>{listPane}</div>
        <div className={`${selected ? "block" : "hidden lg:flex lg:items-center lg:justify-center"} min-h-0 min-w-0`}>
          {threadPane || <p className="p-6 text-center text-sm text-slate-500">Choose a conversation, or start one with “New message”.</p>}
        </div>
      </div>
    </div>
  );
}
