"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { askAbout } from "./portal/ask";
import { createCsvFromBookings } from "@/lib/csvUtils";
import { canTransitionJourneyStatus } from "@/lib/bookingLifecycle";

// D16: the journey statuses an operator may set for a whole departure. The
// server (PATCH /api/operators/manifest) is the real check; this only decides
// which buttons to show, using the same lifecycle rules.
const BOARDING_ACTIONS = ["Boarding", "Departed", "Arrived"] as const;

type Booking = {
  bookingId?: string;
  name?: string;
  phone?: string;
  destination?: string;
  /** The whole route the bus runs. */
  routeName?: string | null;
  travelDate?: string;
  seats?: number;
  seatNumbers?: string[];
  departureId?: string;
  status?: string;
  paymentStatus?: string;
  pickup?: string;
  journeyDestination?: string;
};

type DepartureGroup = {
  departureId: string;
  destination: string;
  travelDate: string;
  passengerCount: number;
};

type Manifest = {
  departure: { capacity: number; travelDate: string; departureTime: string | null; destination: string; direction: string | null };
  passengers: Booking[];
  stops?: { id: string; label: string; time: string | null; seats: number }[];
  seatsFilled: number;
};

// D15: a boarding-day passenger list for one scheduled departure. Derived
// entirely from data already fetched for D14 (BookingsPanel's own
// endpoint) — no separate "list my departures" endpoint, deliberately
// avoiding scope creep into D9 (operator-facing schedule management).
export default function ManifestPanel({
  canManageBoarding = false,
  canCancelBookings = false,
}: {
  canManageBoarding?: boolean;
  canCancelBookings?: boolean;
}) {
  const [groups, setGroups] = useState<DepartureGroup[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [selectedDepartureId, setSelectedDepartureId] = useState<string | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  const load = async () => {
    try {
      const response = await authFetch("/api/operators/bookings");
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Failed to load departures");
        return;
      }
      const byDeparture = new Map<string, DepartureGroup>();
      for (const booking of result.bookings as Booking[]) {
        if (!booking.departureId) continue;
        const existing = byDeparture.get(booking.departureId);
        if (existing) {
          existing.passengerCount += 1;
        } else {
          byDeparture.set(booking.departureId, {
            departureId: booking.departureId,
            destination: booking.routeName || booking.destination || "Destination",
            travelDate: booking.travelDate || "",
            passengerCount: 1,
          });
        }
      }
      setGroups(Array.from(byDeparture.values()).sort((a, b) => a.travelDate.localeCompare(b.travelDate)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load departures");
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const viewManifest = async (departureId: string) => {
    setError("");
    setStatusMessage("");
    setManifestLoading(true);
    setSelectedDepartureId(departureId);
    try {
      const response = await authFetch(`/api/operators/manifest?departureId=${departureId}`);
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Failed to load manifest");
        setManifest(null);
        return;
      }
      setManifest(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load manifest");
    } finally {
      setManifestLoading(false);
    }
  };

  const activePassengers = (manifest?.passengers ?? []).filter(
    (passenger) => passenger.status !== "Cancelled" && passenger.status !== "Expired"
  );
  const availableActions = BOARDING_ACTIONS.filter(
    (status) =>
      activePassengers.length > 0 &&
      activePassengers.some((passenger) => passenger.status !== status) &&
      activePassengers.every((passenger) => canTransitionJourneyStatus(passenger.status ?? "Booked", status))
  );

  const updateJourneyStatus = async (status: (typeof BOARDING_ACTIONS)[number]) => {
    if (!selectedDepartureId) return;
    if (!window.confirm(`Mark all ${activePassengers.length} active passenger(s) on this departure as ${status}?`)) return;
    setError("");
    setStatusMessage("");
    setStatusUpdating(status);
    try {
      const response = await authFetch("/api/operators/manifest", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ departureId: selectedDepartureId, status }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const blockers = Array.isArray(result.details)
          ? ` (${(result.details as { bookingId?: string; currentStatus?: string }[])
              .map((item) => `${item.bookingId}: ${item.currentStatus}`)
              .join(", ")})`
          : "";
        setError(`${result.error || "Failed to update status"}${blockers}`);
        return;
      }
      await viewManifest(selectedDepartureId);
      setStatusMessage(result.message || `Marked ${status}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setStatusUpdating(null);
    }
  };

  // D17: operator cancellation of one passenger or the whole departure. The
  // server (POST /api/operators/bookings/cancel) enforces every rule; the
  // operator never moves money — paid bookings are flagged for the Hawkins
  // team to refund in full.
  const cancelBookings = async (target: { bookingId: string } | { departureId: string }) => {
    if (!selectedDepartureId) return;
    const what = "bookingId" in target ? `booking ${target.bookingId}` : `all ${activePassengers.length} active passenger(s) on this departure`;
    const reason = window
      .prompt(`Cancel ${what}? Enter the reason (it will be sent to the customer):`)
      ?.trim();
    if (reason === undefined) return;
    if (reason.length < 5) {
      setError("Cancellation reason must be at least 5 characters");
      return;
    }
    setError("");
    setStatusMessage("");
    setStatusUpdating("bookingId" in target ? `cancel:${target.bookingId}` : "cancel:departure");
    try {
      const response = await authFetch("/api/operators/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...target, reason }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const blockers = Array.isArray(result.details)
          ? ` (${(result.details as { bookingId?: string; currentStatus?: string }[])
              .map((item) => `${item.bookingId}: ${item.currentStatus}`)
              .join(", ")})`
          : "";
        setError(`${result.error || "Failed to cancel"}${blockers}`);
        return;
      }
      await viewManifest(selectedDepartureId);
      const refunds = Array.isArray(result.refundsNeeded) ? (result.refundsNeeded as string[]) : [];
      setStatusMessage(
        `${result.message}.` +
          (refunds.length
            ? ` ${refunds.length} customer(s) already paid and will get a full refund from Travel with Hawkins: ${refunds.join(", ")}.`
            : "")
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel");
    } finally {
      setStatusUpdating(null);
    }
  };

  const isCancellable = (status?: string) => status === "Booked" || status === "Confirmed" || status === "Boarding";

  const exportCsv = () => {
    if (!manifest) return;
    const csv = createCsvFromBookings(manifest.passengers);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `manifest-${manifest.departure.travelDate}-${selectedDepartureId}.csv`;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <style>{`
        @media print {
          .no-print { display: none !important; }
        }
      `}</style>
      <h2 className="text-base font-semibold text-slate-900">Manifests</h2>
      <p className="mt-1 text-sm text-slate-500">Boarding-day passenger lists for your scheduled intercity departures.</p>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!loaded && !error && <p className="mt-4 text-sm text-slate-500">Loading…</p>}
      {loaded && groups.length === 0 && !error && <p className="mt-4 text-sm text-slate-500">No scheduled departures with passengers yet.</p>}

      {groups.length > 0 && (
        <div className="no-print mt-4 space-y-2">
          {groups.map((group) => (
            <div key={group.departureId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-4 py-3">
              <div>
                <p className="font-semibold text-slate-900">{group.destination}</p>
                <p className="text-xs text-slate-500">
                  {group.travelDate} &middot; {group.passengerCount} passenger{group.passengerCount === 1 ? "" : "s"}
                </p>
              </div>
              <button onClick={() => void viewManifest(group.departureId)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 px-3 py-1.5 text-xs">
                View manifest
              </button>
            </div>
          ))}
        </div>
      )}

      {manifestLoading && <p className="mt-4 text-sm text-slate-500">Loading manifest…</p>}

      {manifest && selectedDepartureId && !manifestLoading && (
        <div className="mt-6 border-t border-slate-200 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">{manifest.departure.destination}</h3>
              <p className="text-sm text-slate-500">
                {manifest.departure.travelDate}
                {manifest.departure.departureTime ? ` · ${manifest.departure.departureTime}` : ""} &middot; {manifest.seatsFilled} of{" "}
                {manifest.departure.capacity} seats filled
              </p>
            </div>
            <div className="no-print flex gap-2">
              {canManageBoarding &&
                availableActions.map((status) => (
                  <button
                    key={status}
                    onClick={() => void updateJourneyStatus(status)}
                    disabled={statusUpdating !== null}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy-midnight disabled:cursor-not-allowed disabled:opacity-60 px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    {statusUpdating === status ? "Saving…" : `Mark ${status}`}
                  </button>
                ))}
              {canCancelBookings && activePassengers.length > 0 && activePassengers.every((p) => isCancellable(p.status)) && (
                <button
                  onClick={() => void cancelBookings({ departureId: selectedDepartureId })}
                  disabled={statusUpdating !== null}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {statusUpdating === "cancel:departure" ? "Cancelling…" : "Cancel departure"}
                </button>
              )}
              <button onClick={() => window.print()} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 px-3 py-1.5 text-xs">
                Print
              </button>
              <button onClick={exportCsv} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 px-3 py-1.5 text-xs">
                Export CSV
              </button>
            </div>
          </div>

          {statusMessage && (
            <p className="no-print mt-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{statusMessage}</p>
          )}

          {manifest.stops && manifest.stops.length > 1 && (
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Seats by boarding stop">
              {manifest.stops.map((stop) => (
                <li key={stop.id} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
                  {stop.label}
                  {stop.time ? ` · ${stop.time}` : ""} · {stop.seats} {stop.seats === 1 ? "seat" : "seats"}
                </li>
              ))}
            </ul>
          )}

          {manifest.passengers.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No passengers booked yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    <th className="pb-2 pr-4">Passenger</th>
                    <th className="pb-2 pr-4">Boards at</th>
                    <th className="pb-2 pr-4">Gets off</th>
                    <th className="pb-2 pr-4">Phone</th>
                    <th className="pb-2 pr-4">Seats</th>
                    <th className="pb-2 pr-4">Status</th>
                    <th className="pb-2">Payment</th>
                    {canCancelBookings && <th className="no-print pb-2" />}
                  </tr>
                </thead>
                <tbody>
                  {manifest.passengers.map((passenger) => (
                    <tr key={passenger.bookingId} className="border-b border-slate-100">
                      <td className="py-3 pr-4 font-semibold text-slate-900">
                        {passenger.name}
                        {passenger.bookingId && (
                          <button
                            type="button"
                            onClick={() => askAbout({ kind: "booking", id: passenger.bookingId!, label: `${passenger.bookingId} · ${passenger.name}` })}
                            className="ml-2 text-xs font-semibold text-navy underline-offset-2 hover:underline"
                          >
                            Ask
                          </button>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">{passenger.pickup || "—"}</td>
                      <td className="py-3 pr-4 text-slate-700">{passenger.journeyDestination || "—"}</td>
                      <td className="py-3 pr-4 text-slate-700">{passenger.phone}</td>
                      <td className="py-3 pr-4 text-slate-700">
                        {passenger.seatNumbers?.length ? (
                          <span className="font-semibold text-navy">No. {passenger.seatNumbers.join(", ")}</span>
                        ) : (
                          passenger.seats
                        )}
                      </td>
                      <td className="py-3 pr-4 capitalize text-slate-700">{passenger.status}</td>
                      <td className="py-3 capitalize text-slate-700">{passenger.paymentStatus}</td>
                      {canCancelBookings && (
                        <td className="no-print py-3 text-right">
                          {passenger.bookingId && isCancellable(passenger.status) && (
                            <button
                              onClick={() => void cancelBookings({ bookingId: passenger.bookingId! })}
                              disabled={statusUpdating !== null}
                              className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
                            >
                              {statusUpdating === `cancel:${passenger.bookingId}` ? "Cancelling…" : "Cancel"}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
