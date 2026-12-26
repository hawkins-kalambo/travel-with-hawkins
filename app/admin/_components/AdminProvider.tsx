"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authFetch } from "@/lib/auth";

export type QueueEntry = { label: string; detail?: string; href: string; phone?: string };
export type QueueGroup = { key: string; title: string; count: number; tone: "urgent" | "review" | "info"; href: string; action: string; entries: QueueEntry[]; failed?: boolean };
export type Work = {
  groups: QueueGroup[];
  summary: { bookingsWeek: number; seatsWeek: number; feesWeek: number; tripsNextWeek: number; seatsSoldNextWeek: number };
  days: { date: string; paid: number; unpaid: number }[];
  checkedAt: string;
};
type Admin = {
  role: string | undefined;
  name: string;
  /** May look, may not change anything. */
  viewer: boolean;
  /** Null while loading, and for people who look after one university. */
  work: Work | null;
  workError: string;
  counts: Record<string, number>;
  reloadWork: () => Promise<void>;
};

const Context = createContext<Admin | null>(null);
export function useAdmin(): Admin {
  const admin = useContext(Context);
  if (!admin) throw new Error("useAdmin is only for pages inside the admin portal");
  return admin;
}

/**
 * Who is signed in, and what is waiting. The menu and Today share one look
 * at the work list, once a minute, and only while the page is on screen.
 */
export default function AdminProvider({ children }: { children: ReactNode }) {
  const [person, setPerson] = useState<{ role?: string; name: string }>({ name: "" });
  const [work, setWork] = useState<Work | null>(null);
  const [workError, setWorkError] = useState("");
  const [operatorUnread, setOperatorUnread] = useState<number | null>(null);
  const global = person.role === "super_admin" || person.role === "admin";

  useEffect(() => {
    let cancelled = false;
    // Right after signing in, the first try can come too early.
    const ask = async (tries: number): Promise<void> => {
      const response = await authFetch("/api/profile").catch(() => null);
      const body = response?.ok ? ((await response.json()) as { profile?: { role?: string; full_name?: string; email?: string } }) : null;
      if (cancelled) return;
      if (body?.profile?.role) return setPerson({ role: body.profile.role, name: body.profile.full_name || body.profile.email || "" });
      if (tries > 1) window.setTimeout(() => void ask(tries - 1), 400);
    };
    void ask(4);
    return () => { cancelled = true; };
  }, []);

  const reloadWork = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/admin/work-queue", { cache: "no-store" })).json();
      if (!result.success) return setWorkError(result.error || "We could not load the work list.");
      setWork(result);
      setWorkError("");
    } catch {
      setWorkError("We could not reach the server. We keep trying.");
    }
  }, []);
  useEffect(() => {
    if (!global) return;
    const first = window.setTimeout(() => void reloadWork(), 0);
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void reloadWork(); }, 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [global, reloadWork]);

  // Asking also tells the system someone is here, so a bus company's message
  // does not send the team an SMS.
  useEffect(() => {
    if (!global) return;
    let cancelled = false;
    const check = () => authFetch("/api/admin/operator-messages?peek=1").then((r) => r.json() as Promise<{ unreadTotal?: number }>).then((b) => { if (!cancelled) setOperatorUnread(b.unreadTotal ?? 0); }).catch(() => undefined);
    void check();
    const id = window.setInterval(check, 30_000);
    window.addEventListener("twh:operator-messages-read", check);
    return () => { cancelled = true; window.clearInterval(id); window.removeEventListener("twh:operator-messages-read", check); };
  }, [global]);

  const value = useMemo<Admin>(() => {
    const counts = Object.fromEntries((work?.groups ?? []).filter((group) => !group.failed).map((group) => [group.key, group.count]));
    if (operatorUnread !== null) counts["operator-messages"] = operatorUnread;
    return { role: person.role, name: person.name, viewer: person.role === "viewer", work, workError, counts, reloadWork };
  }, [person, work, workError, operatorUnread, reloadWork]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
