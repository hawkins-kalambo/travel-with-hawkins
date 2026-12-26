"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import SeatMap from "@/app/components/SeatMap";
import {
  addRow,
  buildTemplate,
  removeLastRow,
  seatCount,
  TEMPLATES,
  toggleCell,
  type SeatLayout,
  type TemplateId,
} from "@/lib/seatLayout";
import { fieldInput } from "@/app/components/booking/styles";
import { count, Panel, Say, smallNavy, smallPlain, textLink, Waiting } from "./portal/look";

/**
 * Lets an operator draw how the seats in one bus are arranged: pick a
 * starting shape, then tap places to add or remove seats. Saving sets the
 * bus's seat count, and travellers pick seats from this map when they book.
 */
export default function SeatLayoutEditor({ vehicleId, busName, onSaved }: { vehicleId: string; busName: string; onSaved: () => void }) {
  const [layout, setLayout] = useState<SeatLayout | null>(null);
  const [saved, setSaved] = useState<SeatLayout | null>(null);
  const [reserved, setReserved] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [template, setTemplate] = useState<TemplateId | null>(null);
  const [showShapes, setShowShapes] = useState(false);
  const [rows, setRows] = useState(12);
  const [backRow, setBackRow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await authFetch(`/api/operators/vehicles/${vehicleId}/seat-layout`);
        const result = await response.json();
        if (cancelled) return;
        if (!result.success) setError(result.error || "We could not load the seats");
        else {
          setLayout(result.layout);
          setSaved(result.layout);
          setReserved(result.reservedSeats ?? []);
        }
      } catch {
        if (!cancelled) setError("We could not reach the server. Check your connection.");
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vehicleId]);

  const choose = (id: TemplateId, nextRows = rows, nextBack = backRow) => {
    setTemplate(id);
    setMessage("");
    setLayout(buildTemplate(id, { rows: nextRows, backRow: nextBack }));
  };

  const pickTemplate = (id: TemplateId) => {
    const defaults = TEMPLATES.find((t) => t.id === id)?.defaultRows ?? rows;
    setRows(defaults);
    setBackRow(false);
    choose(id, defaults, false);
  };

  const save = async () => {
    if (!layout || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await authFetch(`/api/operators/vehicles/${vehicleId}/seat-layout`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "We could not save the seats");
        return;
      }
      setLayout(result.layout);
      setSaved(result.layout);
      setTemplate(null);
      setShowShapes(false);
      setMessage(
        `Saved. ${busName} now has ${result.capacity} seats` +
          (result.upcomingTrips ? `, and its ${count(result.upcomingTrips, "coming trip")} sell${result.upcomingTrips === 1 ? "s" : ""} that many.` : ".")
      );
      onSaved();
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setSaving(false);
    }
  };

  const changed = JSON.stringify(layout) !== JSON.stringify(saved);
  const isCoach = template === "coach-2-2" || template === "coach-2-3";

  return (
    <Panel title="Seats" note="Draw the seats as they are in the bus. Travellers pick theirs from this map.">
      <div className="mt-4 grid gap-4">
        {error && <Say tone="bad">{error}</Say>}
        {message && <Say tone="good">{message}</Say>}
        {!loaded && <Waiting />}

        {loaded && (!layout || showShapes || template) && (
          <div>
            <p className="mb-2 text-[15px] font-bold">{layout ? "Which shape is closest?" : "Which shape is closest to your bus?"}</p>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {TEMPLATES.map((shape) => (
                <button key={shape.id} type="button" onClick={() => pickTemplate(shape.id)} aria-pressed={template === shape.id} className={`rounded-xl border-2 p-3.5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${template === shape.id ? "border-orange bg-orange-soft" : "border-[#d3dcea] bg-white hover:border-navy"}`}>
                  <span className="block text-base font-bold">{shape.label}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-slate-text">{shape.hint}</span>
                </button>
              ))}
            </div>
            {isCoach && template && (
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
                <label className="flex items-center gap-3 text-base">
                  Rows of seats
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={23}
                    value={rows}
                    onChange={(event) => {
                      const n = Math.max(1, Math.min(23, Number(event.target.value) || 1));
                      setRows(n);
                      choose(template, n, backRow);
                    }}
                    className={`${fieldInput.replace("w-full", "w-20")} text-center font-bold`}
                  />
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
                  <input
                    type="checkbox"
                    checked={backRow}
                    onChange={(event) => {
                      setBackRow(event.target.checked);
                      choose(template, rows, event.target.checked);
                    }}
                    className="h-6 w-6 flex-none accent-[#0d2655]"
                  />
                  The back row has a middle seat
                </label>
              </div>
            )}
          </div>
        )}

        {layout && (
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-10">
            <div className="overflow-x-auto max-sm:mx-auto">
              <SeatMap layout={layout} mode="edit" locked={reserved} onCell={(r, c) => { setMessage(""); setLayout(toggleCell(layout, r, c)); }} />
            </div>
            <div className="grid gap-5 sm:sticky sm:top-6 sm:max-w-sm">
              <p className="leading-tight"><span className="block text-[44px] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-navy">{seatCount(layout)}</span><span className="text-base text-slate-text">seats for passengers</span></p>
              <ul className="grid gap-1.5 text-[15px] leading-relaxed text-[#27394d]">
                <li>Tap a seat to take it out, for a door or luggage.</li>
                <li>Tap a <span className="font-extrabold">+</span> to put a seat there.</li>
                <li>Seats are numbered from the front, left to right.</li>
              </ul>
              {reserved.length > 0 && <Say tone="wait">{reserved.length === 1 ? `Seat ${reserved[0]} is` : reserved.length > 8 ? `${reserved.length} seats (orange) are` : `Seats ${reserved.join(", ")} are`} booked on a coming trip, so {reserved.length === 1 ? "it has" : "they have"} to stay. You can still add seats at the back.</Say>}
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setLayout(addRow(layout))} className={smallPlain}>Add a row</button>
                <button type="button" onClick={() => setLayout(removeLastRow(layout))} className={smallPlain}>Remove the last row</button>
                {!template && !showShapes && <button type="button" onClick={() => setShowShapes(true)} className={textLink}>Start again from a shape</button>}
              </div>
              <div className="flex flex-wrap gap-2 border-t border-[#e6ebf3] pt-5">
                <button type="button" onClick={() => void save()} disabled={!changed || saving} aria-busy={saving} className={smallNavy}>{saving ? "Saving" : "Save the seats"}</button>
                {changed && saved && <button type="button" onClick={() => { setLayout(saved); setTemplate(null); setShowShapes(false); }} className={smallPlain}>Undo my changes</button>}
              </div>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
