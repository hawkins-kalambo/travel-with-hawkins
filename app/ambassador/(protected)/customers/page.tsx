"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { generateManifestPdfBlob } from "@/lib/manifestGenerator";
import { lostReason, roadOf, stageOf, type Stage } from "@/lib/ambassadorEarnings";
import { fieldInput } from "@/app/components/booking/styles";
import { Choice, count, Panel, smallPlain, today } from "@/app/components/portal/look";
import { useAmbassador } from "../../_components/AmbassadorProvider";
import HowItWorks from "../../_components/HowItWorks";
import PersonRow from "../../_components/PersonRow";

type Show = "all" | "unpaid" | "good";
const IN: Record<Show, Stage[]> = { all: ["unpaid", "checking", "ready", "paid"], unpaid: ["unpaid"], good: ["checking", "ready", "paid"] };
const WORDS: Record<Stage, string> = { unpaid: "Not paid yet", checking: "Checking", ready: "Earned", paid: "Paid to you", lost: "" };

export default function AmbassadorPeoplePage() {
  const { me, code, origin, people, pay } = useAmbassador();
  const [show, setShow] = useState<Show>("all");
  const [search, setSearch] = useState("");
  const now = today();
  const words = search.trim().toLowerCase();
  const found = people.filter((row) => !words || `${row.customer_name} ${row.customer_phone} ${row.route} ${row.booking_id}`.toLowerCase().includes(words));
  const shown = found.filter((row) => IN[show].includes(stageOf(row, now)));
  const lost = show === "all" ? found.filter((row) => stageOf(row, now) === "lost") : [];

  const download = () => {
    const blob = generateManifestPdfBlob(me.full_name ?? "", code, people.map((row) => {
      const stage = stageOf(row, now);
      return { customerName: row.customer_name, customerPhone: row.customer_phone, route: roadOf(row.route), travelDate: row.travel_date, commissionStatus: stage === "lost" ? lostReason(row) : WORDS[stage] };
    }));
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `people-${code}.pdf`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  if (!people.length) return <div className="max-w-2xl"><HowItWorks title="Nobody has booked with your code yet" pay={pay} /></div>;
  const waiting = people.filter((row) => stageOf(row, now) === "unpaid").length;
  return (
    <div className="grid gap-4 lg:max-w-4xl">
      <Choice label="Which people" value={show} onChange={setShow} options={[{ value: "all", label: "Everyone" }, { value: "unpaid", label: "Not paid" }, { value: "good", label: "Paid" }]} />
      {people.length > 6 && <input aria-label="Find a person" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, phone or trip" className={fieldInput} />}
      <Panel
        title={shown.length ? count(shown.length, "person", "people") : words ? "Nobody by that name here" : show === "unpaid" ? "Everybody has paid" : "Nobody here yet"}
        note={waiting && show !== "good" && !words ? `${count(waiting, "person has", "people have")} not paid for the seat yet. A friendly reminder helps.` : undefined}
      >
        <ul className="divide-y divide-[#e6ebf3]">{shown.map((row) => <PersonRow key={row.id} row={row} me={me.full_name ?? ""} origin={origin} actions />)}</ul>
        {lost.length > 0 && (
          <details className="mt-3 border-t border-[#e6ebf3] pt-1">
            <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] font-bold text-slate-text">{count(lost.length, "booking")} that did not happen</summary>
            <ul className="divide-y divide-[#e6ebf3]">{lost.map((row) => <PersonRow key={row.id} row={row} me={me.full_name ?? ""} origin={origin} />)}</ul>
          </details>
        )}
      </Panel>
      <button type="button" onClick={download} className={`${smallPlain} justify-self-start`}><Download size={18} aria-hidden="true" /> Download the list</button>
    </div>
  );
}
