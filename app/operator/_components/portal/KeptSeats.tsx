"use client";

import { useState } from "react";
import SeatMap from "@/app/components/SeatMap";
import type { SeatLayout } from "@/lib/seatLayout";
import { count, Panel, Say, smallNavy, smallPlain } from "./look";
import { send } from "./send";

/** The seats of one bus that never go on sale online, on every new trip. */
export default function KeptSeats({ vehicleId, layout, kept, onSaved }: { vehicleId: string; layout: SeatLayout; kept: string[]; onSaved: () => void }) {
  const [saved, setSaved] = useState(kept);
  const [chosen, setChosen] = useState(kept);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const changed = [...chosen].sort().join() !== [...saved].sort().join();
  const save = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    const sent = await send(`/api/operators/vehicles/${vehicleId}`, "PATCH", { officeSeats: chosen });
    setBusy(false);
    if (!sent.ok) return setError(sent.error);
    setSaved(chosen);
    setMessage(chosen.length ? `Saved. New trips with this bus keep ${count(chosen.length, "seat")} for your office.` : "Saved. New trips sell every seat online.");
    onSaved();
  };
  return (
    <Panel title="Seats you always sell yourself" note="Do you sell tickets at your office too? Tap the seats you want to keep. Travellers never see them as free.">
      <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:gap-10">
        <div className="max-w-full overflow-x-auto sm:flex-none"><SeatMap layout={layout} mode="pick" kept={chosen} onSeat={(seat) => { setMessage(""); setChosen(chosen.includes(seat) ? chosen.filter((one) => one !== seat) : [...chosen, seat]); }} /></div>
        <div className="grid w-full gap-4 sm:max-w-sm">
          <p className="leading-tight"><span className="block text-[44px] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-navy">{chosen.length}</span><span className="text-base text-slate-text">kept for your office</span></p>
          <p className="text-[15px] leading-relaxed text-[#27394d]">This starts with the next trips you add. For a trip already on sale, open the trip and choose its seats there.</p>
          {error && <Say tone="bad">{error}</Say>}
          {message && <Say tone="good">{message}</Say>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void save()} disabled={!changed || busy} className={smallNavy}>{busy ? "Saving" : "Save these seats"}</button>
            {changed && <button type="button" onClick={() => setChosen(saved)} className={smallPlain}>Undo</button>}
          </div>
        </div>
      </div>
    </Panel>
  );
}
