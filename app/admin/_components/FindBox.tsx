"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Search, X } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { findPages, type AdminGroup } from "@/lib/adminNav";
import { Tag, type Tone } from "@/app/components/portal/look";

type Found = { kind: string; title: string; note: string; href: string; state?: { tone: Tone; text: string } };

/** One box for everything: a name, a phone number, a booking number or a page. */
export default function FindBox({ groups, onClose }: { groups: AdminGroup[]; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<{ for: string; results: Found[]; error?: string } | null>(null);
  const [at, setAt] = useState(0);
  const asked = typed.trim();

  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    if (asked.length < 2) return;
    let cancelled = false;
    const id = window.setTimeout(async () => {
      try {
        const result = await (await authFetch(`/api/admin/search?q=${encodeURIComponent(asked)}`)).json();
        if (!cancelled) setFound({ for: asked, results: result.success ? result.results : [], error: result.success ? undefined : result.error });
      } catch {
        if (!cancelled) setFound({ for: asked, results: [], error: "We could not reach the server." });
      }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(id); };
  }, [asked]);

  const ready = asked.length < 2 || found?.for === asked;
  const rows = useMemo<Found[]>(() => [...(asked.length >= 2 ? found?.results ?? [] : []), ...findPages(groups, asked).map((page) => ({ kind: "Page", title: page.label, note: "", href: page.href }))], [asked, found, groups]);
  const chosen = Math.min(at, Math.max(0, rows.length - 1));
  const open = (href: string) => { onClose(); router.push(href); };

  return (
    <dialog ref={box} aria-label="Find" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === box.current) onClose(); }} className="m-0 h-full max-h-none w-full max-w-none bg-white p-0 text-navy-midnight backdrop:bg-navy-midnight/60 sm:mx-auto sm:mt-[10vh] sm:h-auto sm:max-h-[75vh] sm:max-w-xl sm:rounded-[20px] sm:shadow-2xl">
      <form onSubmit={(event) => { event.preventDefault(); if (rows[chosen] && ready) open(rows[chosen].href); }} className="flex h-full flex-col sm:max-h-[75vh]">
        <div className="flex items-center gap-3 border-b border-[#e6ebf3] px-4 sm:px-5">
          <Search size={22} aria-hidden="true" className="flex-none text-slate-text" />
          <input
            autoFocus
            value={typed}
            onChange={(event) => { setTyped(event.target.value); setAt(0); }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              setAt(Math.min(rows.length - 1, Math.max(0, chosen + (event.key === "ArrowDown" ? 1 : -1))));
            }}
            aria-label="Name, phone or booking number"
            placeholder="Name, phone or booking number"
            autoComplete="off"
            className="min-h-16 min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none placeholder:font-normal placeholder:text-[#7486a0]"
          />
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid h-11 w-11 flex-none place-items-center rounded-full text-navy hover:bg-[#eef3fa]"><X size={22} aria-hidden="true" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-3">
          {rows.length > 0 && (
            <ul>
              {rows.map((row, index) => (
                <li key={`${row.kind}-${row.href}`}>
                  <button type="button" onClick={() => open(row.href)} onMouseMove={() => setAt(index)} className={`flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left sm:px-5 ${index === chosen ? "bg-[#eef3fa]" : ""}`}>
                    <span className="min-w-0 flex-1"><span className="block truncate text-base font-bold leading-snug">{row.title}</span><span className="block truncate text-sm leading-snug text-slate-text">{[row.kind, row.note].filter(Boolean).join(", ")}</span></span>
                    {row.state ? <Tag tone={row.state.tone}>{row.state.text}</Tag> : <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#8da2c2]" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p role="status" className="px-4 pt-4 text-[15px] leading-relaxed text-slate-text sm:px-5">
            {found?.error && ready ? found.error : asked.length < 2 ? "You can also type a bus company, an ambassador or a page, like payouts." : !ready ? "Looking" : rows.length ? "" : `We found nothing for "${asked}". Try the last digits of the phone number.`}
          </p>
        </div>
      </form>
    </dialog>
  );
}
