"use client";

import { useState } from "react";
import Image from "next/image";
import JourneyBand from "@/app/components/booking/JourneyBand";
import { panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { BoardNotice } from "./pieces";

const PROMISES = ["I will keep what I read here private.", "I will say so when I have a personal interest in a vote, and not vote on it.", "I give advice. The founders make the final decision."];

/** Shown once, at the first sign-in. Nothing else opens before it is accepted. */
export default function BoardPromise({ name, onAccept }: { name: string; onAccept: () => Promise<string | null> }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="min-h-screen bg-off-white text-navy-midnight">
      <header className="border-b border-border-light bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2.5 px-4 sm:px-8">
          <Image src="/logo.png" width={40} height={40} className="h-9 w-9 object-contain" alt="" />
          <span className="text-base font-extrabold text-navy">Board of Advisors</span>
        </div>
      </header>
      <JourneyBand title={`Welcome, ${name}`} subtitle="One promise before you start" />
      <main className="mx-auto max-w-xl px-4 pb-16 pt-4 lg:pt-8">
        <section className={panel}>
          <h2 className={panelTitle}>Our promise to each other</h2>
          <ul className="mt-3 grid gap-3">
            {PROMISES.map((promise) => (
              <li key={promise} className="flex gap-3 text-base leading-snug"><span aria-hidden="true" className="mt-2 h-2 w-2 flex-none rounded-full bg-orange" />{promise}</li>
            ))}
          </ul>
          <label className="mt-5 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-[1.5px] border-[#b9c5d8] px-4 py-2 text-base font-bold has-checked:border-navy has-checked:bg-[#eef3fa]">
            <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="h-6 w-6 flex-none accent-[#0d2655]" />
            I accept
          </label>
          {error && <div className="mt-4"><BoardNotice tone="bad">{error}</BoardNotice></div>}
          <button
            type="button"
            disabled={!agreed || busy}
            onClick={async () => {
              setBusy(true);
              setError((await onAccept()) ?? "");
              setBusy(false);
            }}
            className={`${primaryButton} mt-4 w-full`}
          >
            {busy ? "Opening" : "Open the board portal"}
          </button>
        </section>
      </main>
    </div>
  );
}
