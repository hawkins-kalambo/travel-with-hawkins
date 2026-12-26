"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconBus, IconCalendar, IconCar, IconChevronRight, IconCreditCard, IconSearch, IconShield, IconTicket } from "../components/Icon";
import HelpAnswers from "../components/help/HelpAnswers";
import TalkToUs from "../components/help/TalkToUs";
import { HELP_TOPICS, helpAnswers, searchHelp, type HelpTopic } from "@/lib/helpAnswers";

const ICONS: Record<HelpTopic, typeof IconBus> = { booking: IconBus, paying: IconCreditCard, changes: IconCalendar, travel: IconTicket, services: IconCar, safety: IconShield };
const TOPICS = Object.entries(HELP_TOPICS) as [HelpTopic, string][];

export default function HelpDesk() {
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<string>();
  const found = searchHelp(query);
  const searching = query.trim().length > 1;

  // A link such as /help#refund opens that answer.
  useEffect(() => {
    const show = () => {
      const id = window.location.hash.slice(1);
      if (!helpAnswers.some((answer) => answer.id === id)) return;
      setOpened(id);
      window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 0);
    };
    const first = window.setTimeout(show, 0);
    window.addEventListener("hashchange", show);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("hashchange", show);
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8">
      <form role="search" onSubmit={(event) => event.preventDefault()} className="mt-5 lg:mt-8">
        <label className="flex min-h-[60px] items-center gap-3 rounded-2xl bg-white px-4 shadow-[0_4px_14px_rgba(11,25,49,0.1)] focus-within:ring-4 focus-within:ring-orange/50 lg:min-h-[72px] lg:px-6">
          <IconSearch className="h-6 w-6 flex-none text-orange-text" />
          <span className="sr-only">Search for an answer</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Refund, ticket, luggage" autoComplete="off" className="min-h-11 w-full min-w-0 bg-transparent text-lg text-navy-midnight outline-none placeholder:text-[#7486a0]" />
        </label>
      </form>

      <div className="mt-5 grid items-start gap-6 lg:mt-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10">
        <div className="grid min-w-0 gap-8 lg:gap-10">
          {searching ? (
            <section aria-live="polite">
              <h2 className="mb-4 text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy">{found.length ? "Answers that may help" : "No answer for that yet"}</h2>
              {found.length ? <HelpAnswers key={found[0].id} answers={found} open={found[0].id} /> : <p className="text-base leading-relaxed text-[#43566a]">Try another word, or ask us on WhatsApp or by phone.</p>}
              <button type="button" onClick={() => setQuery("")} className="mt-3 min-h-11 text-base font-bold text-navy underline decoration-orange decoration-2 underline-offset-4">Show all answers</button>
            </section>
          ) : (
            <>
              <nav aria-label="Topics">
                <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                  {TOPICS.map(([topic, label]) => {
                    const Icon = ICONS[topic];
                    return (
                      <li key={topic}>
                        <a href={`#topic-${topic}`} className="flex h-full min-h-[92px] flex-col justify-between gap-3 rounded-2xl bg-white p-4 text-base font-extrabold leading-tight text-navy shadow-[0_4px_14px_rgba(11,25,49,0.07)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(11,25,49,0.12)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/50">
                          <Icon className="h-6 w-6 text-orange-text" />
                          {label}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </nav>
              {TOPICS.map(([topic, label]) => (
                <section key={topic} id={`topic-${topic}`} className="scroll-mt-24">
                  <h2 className="mb-3 text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy">{label}</h2>
                  <HelpAnswers key={`${topic}-${opened ?? ""}`} answers={helpAnswers.filter((answer) => answer.topic === topic)} open={opened} />
                </section>
              ))}
            </>
          )}
        </div>
        <div className="grid gap-4 lg:sticky lg:top-24">
          <Link href="/payment" className="flex min-h-[76px] items-center gap-4 rounded-[20px] bg-orange px-5 py-4 text-navy-midnight transition hover:bg-orange-bright focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-navy/40">
            <IconTicket className="h-7 w-7 flex-none" />
            <span className="min-w-0 flex-1"><span className="block text-lg font-extrabold leading-tight">Find my booking</span><span className="block text-[15px] leading-snug">See your ticket or pay what is left</span></span>
            <IconChevronRight className="h-5 w-5 flex-none" />
          </Link>
          <TalkToUs />
        </div>
      </div>
    </div>
  );
}
