"use client";

import { ChevronRight, LogOut } from "lucide-react";
import { PAGES, signOut, thumbTabs, type FrameLink, type Page } from "./OperatorFrame";
import { Panel } from "./look";
import type { PortalTab } from "./types";

/** On a phone: every page that isn't in the bottom menu. */
export default function MoreTab({ links, person, onGo }: { links: FrameLink[]; person: string; onGo: (tab: PortalTab) => void }) {
  const thumbs = thumbTabs(links);
  const rest = (Object.keys(PAGES) as Page[]).filter((page) => !thumbs.includes(page) && links.some((link) => link.tab === page));
  return (
    <div className="grid gap-4">
      <Panel className="!p-2">
        <ul className="divide-y divide-[#e6ebf3]">
          {rest.map((page) => {
            const { icon: Icon, label, note } = PAGES[page];
            const badge = links.find((link) => link.tab === page)?.badge ?? 0;
            return (
              <li key={page}>
                <button type="button" onClick={() => onGo(page)} className="flex min-h-[68px] w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
                  <Icon size={23} strokeWidth={2} aria-hidden="true" className="flex-none text-navy" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-snug">{label}</span>
                    <span className="block text-sm leading-snug text-slate-text">{note}</span>
                  </span>
                  {badge > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-orange px-1.5 text-[13px] font-bold">{badge}</span>}
                  <ChevronRight size={19} aria-hidden="true" className="flex-none text-[#8da2c2]" />
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel className="flex items-center justify-between gap-4">
        <p className="text-[15px] text-slate-text">You are signed in as <span className="font-bold text-navy-midnight">{person}</span></p>
        <button type="button" onClick={() => void signOut()} className="inline-flex min-h-11 flex-none items-center gap-2 text-[15px] font-bold text-red-700"><LogOut size={18} aria-hidden="true" /> Sign out</button>
      </Panel>
    </div>
  );
}
