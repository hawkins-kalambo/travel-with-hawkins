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
import { buttonPrimary, buttonSecondary, Notice } from "./portal/ui";

/**
 * Lets an operator draw how the seats in one bus are arranged: pick a
 * starting shape, then tap places to add or remove seats. Saving sets the
 * bus's seat count, and travellers pick seats from this map when they book.
 */
export default function SeatLayoutEditor({ vehicleId, busName, onSaved, onClose }: { vehicleId: string; busName: string; onSaved: () => void; onClose: () => void }) {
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
        if (!result.success) setError(result.error || "Couldn't load the seat layout");
        else {
          setLayout(result.layout);
          setSaved(result.layout);
          setReserved(result.reservedSeats ?? []);
        }
      } catch {
        if (!cancelled) setError("Couldn't reach the server. Check your connection.");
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
        setError(result.error || "Couldn't save the layout");
        return;
      }
      setLayout(result.layout);
      setSaved(result.layout);
      setTemplate(null);
      setShowShapes(false);
      setMessage(
        `Saved. ${busName} now has ${result.capacity} seats` +
          (result.upcomingTrips ? `, and its ${result.upcomingTrips} upcoming trip${result.upcomingTrips === 1 ? "" : "s"} sell that many.` : ".")
      );
      onSaved();
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const changed = JSON.stringify(layout) !== JSON.stringify(saved);
  const isCoach = template === "coach-2-2" || template === "coach-2-3";

  return (
    <div className="mt-3 w-full rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-navy">Seat layout · {busName}</h4>
          <p className="mt-0.5 text-sm text-slate-600">Travellers see this map and pick their seats when they book.</p>
        </div>
        <button type="button" onClick={onClose} className={buttonSecondary}>Close</button>
      </div>

      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      {message && <div className="mt-3"><Notice tone="success">{message}</Notice></div>}
      {!loaded && <p className="mt-4 text-sm text-slate-500">Loading…</p>}

      {loaded && (!layout || showShapes || template) && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-slate-700">{layout ? "Starting shape" : "Choose a starting shape, then tap seats to match your bus"}</p>
          <div className="grid gap-2 sm:grid-cols-4">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => pickTemplate(t.id)}
                aria-pressed={template === t.id}
                className={`rounded-xl border-2 p-3 text-left transition ${template === t.id ? "border-navy bg-navy/5" : "border-slate-200 hover:border-navy/50"}`}
              >
                <span className="block text-sm font-semibold text-navy">{t.label}</span>
                <span className="mt-0.5 block text-xs text-slate-600">{t.hint}</span>
              </button>
            ))}
          </div>
          {isCoach && template && (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                Rows of seats
                <input
                  type="number"
                  min={1}
                  max={23}
                  value={rows}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(23, Number(e.target.value) || 1));
                    setRows(n);
                    choose(template, n, backRow);
                  }}
                  className="min-h-11 w-20 rounded-xl border border-slate-300 px-3 text-center text-sm"
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={backRow}
                  onChange={(e) => {
                    setBackRow(e.target.checked);
                    choose(template, rows, e.target.checked);
                  }}
                  className="h-4 w-4"
                />
                Seat across the aisle in the back row
              </label>
            </div>
          )}
        </div>
      )}

      {layout && (
        <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-start">
          <div className="overflow-x-auto">
            <SeatMap layout={layout} mode="edit" locked={reserved} onCell={(r, c) => { setMessage(""); setLayout(toggleCell(layout, r, c)); }} />
          </div>
          <div className="space-y-4 lg:max-w-xs">
            <div>
              <p className="text-3xl font-bold text-navy">{seatCount(layout)}</p>
              <p className="text-sm text-slate-600">seats for passengers</p>
            </div>
            <ul className="space-y-1 text-sm text-slate-600">
              <li>Tap a seat to remove it (for a door, stairs or luggage space).</li>
              <li>Tap a <span className="font-semibold">+</span> to put a seat there.</li>
              <li>Seats are numbered front to back, left to right, like the conductor counts them.</li>
            </ul>
            {reserved.length > 0 && (
              <Notice tone="info">
                Seat{reserved.length === 1 ? "" : "s"} {reserved.join(", ")} {reserved.length === 1 ? "is" : "are"} booked on upcoming trips (orange), so {reserved.length === 1 ? "it has" : "they have"} to stay where {reserved.length === 1 ? "it is" : "they are"}. You can still add seats at the back.
              </Notice>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setLayout(addRow(layout))} className={buttonSecondary}>Add a row</button>
              <button type="button" onClick={() => setLayout(removeLastRow(layout))} className={buttonSecondary}>Remove last row</button>
              {!template && !showShapes && <button type="button" onClick={() => setShowShapes(true)} className={buttonSecondary}>Start from a shape</button>}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={save} disabled={!changed || saving} className={buttonPrimary} aria-busy={saving}>
                {saving ? "Saving…" : "Save layout"}
              </button>
              {changed && saved && (
                <button type="button" onClick={() => { setLayout(saved); setTemplate(null); setShowShapes(false); }} className={buttonSecondary}>Undo changes</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
