"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { BoardAdvisor, BoardData } from "@/lib/board";
import { logout } from "@/lib/auth";
import { panel, primaryButton } from "@/app/components/booking/styles";
import BoardPromise from "./BoardPromise";

type BoardContextValue = {
  board: BoardData;
  /** Sends an action, then loads the newest data. Returns an error message, or null when it worked. */
  act: (body: Record<string, unknown>) => Promise<string | null>;
  reload: () => Promise<void>;
  signOut: () => void;
};
const BoardContext = createContext<BoardContextValue | null>(null);
export function useBoard(): BoardContextValue {
  const value = useContext(BoardContext);
  if (!value) throw new Error("useBoard needs BoardProvider");
  return value;
}

export default function BoardProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [advisor, setAdvisor] = useState<BoardAdvisor | null>(null);
  const [board, setBoard] = useState<BoardData | null>(null);
  const [error, setError] = useState<{ text: string; notOnBoard: boolean } | null>(null);

  const signOut = useCallback(() => void logout().then(() => router.push("/board/login")), [router]);

  const load = useCallback(async () => {
    const res = await fetch("/api/board", { cache: "no-store" }).catch(() => null);
    if (res?.status === 401) return router.push("/board/login");
    const data = await res?.json().catch(() => null);
    if (!res?.ok || !data?.success) return setError({ text: data?.error ?? "We could not reach the board portal. Check your connection.", notOnBoard: res?.status === 403 });
    setError(null);
    setAdvisor(data.advisor);
    setBoard(data.board);
  }, [router]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(first);
  }, [load]);

  const act = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch("/api/board", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (!data?.success) return String(data?.error ?? "That did not go through. Check your connection and try again.");
      await load();
      return null;
    },
    [load]
  );

  if (error && !board) {
    return (
      <main className="grid min-h-screen place-items-center bg-navy-midnight px-4">
        <section className={`${panel} w-full max-w-md`}>
          <h1 className="text-xl font-extrabold text-navy">{error.notOnBoard ? "This account is not on the board" : "We could not open the board portal"}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-text">{error.notOnBoard ? "Sign in with the email address that received the invitation." : error.text}</p>
          <button type="button" onClick={() => (error.notOnBoard ? signOut() : void load())} className={`${primaryButton} mt-5 w-full`}>{error.notOnBoard ? "Use another email" : "Try again"}</button>
        </section>
      </main>
    );
  }
  if (advisor?.needsPromise) return <BoardPromise name={advisor.name} onAccept={() => act({ action: "promise" })} />;
  if (!board) {
    return (
      <div role="status" aria-label="Loading the board portal" className="min-h-screen bg-off-white">
        <div className="h-16 border-b border-border-light bg-white lg:h-[72px]" />
        <div className="h-36 bg-navy lg:h-52" />
        <div className="mx-auto grid max-w-6xl animate-pulse gap-4 px-4 pt-4 sm:px-8 lg:grid-cols-[1.5fr_1fr] lg:pt-8">
          <div className="h-80 rounded-[20px] bg-[#dfe7f2]" />
          <div className="h-56 rounded-[20px] bg-[#dfe7f2]" />
        </div>
      </div>
    );
  }
  return <BoardContext value={{ board, act, reload: load, signOut }}>{children}</BoardContext>;
}
