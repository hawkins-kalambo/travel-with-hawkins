"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";

type VisitorBooking = {
  bookingId: string;
  name: string;
  phone: string | null;
  email: string | null;
  trip: string;
  pickup: string | null;
  details: string | null;
  passengers: number | null;
  bags: number | null;
  pickupAt: string | null;
  flightNumber: string | null;
  country: string | null;
  notes: string | null;
  price: number;
  yourShare: number;
  partnerStatus: "pending" | "accepted" | "declined" | "timed_out" | null;
  respondBy: string | null;
  refunded: boolean;
  assignedDriverId: string | null;
  assignedVehicleId: string | null;
  suggestedVehicleId: string | null;
};

type Option = { id: string; name: string; phone?: string | null; registration?: string; capacity?: number | null };

function malawiTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Blantyre", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting for you", tone: "bg-amber-50 text-amber-800" },
  accepted: { label: "Accepted", tone: "bg-green-50 text-green-800" },
  declined: { label: "Declined", tone: "bg-gray-100 text-gray-700" },
  timed_out: { label: "Not answered in time", tone: "bg-red-50 text-red-700" },
};

// Visitor transfers, partner side: paid airport pickups / tourist trips to
// accept (choosing the driver and vehicle) or decline.
export default function VisitorBookingsPanel({ canManage }: { canManage: boolean }) {
  const [bookings, setBookings] = useState<VisitorBooking[]>([]);
  const [drivers, setDrivers] = useState<Option[]>([]);
  const [vehicles, setVehicles] = useState<Option[]>([]);
  const [choice, setChoice] = useState<Record<string, { driverId: string; vehicleId: string }>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = async () => {
    const response = await authFetch("/api/operators/transfer-bookings");
    const result = await response.json();
    if (result.success) {
      setBookings(result.bookings);
      setDrivers(result.drivers);
      setVehicles(result.vehicles);
    }
    setLoaded(true);
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const pick = (booking: VisitorBooking) =>
    choice[booking.bookingId] ?? {
      driverId: booking.assignedDriverId ?? "",
      vehicleId: booking.assignedVehicleId ?? booking.suggestedVehicleId ?? "",
    };

  const respond = async (booking: VisitorBooking, payload: Record<string, unknown>) => {
    setError("");
    setBusy(booking.bookingId);
    const response = await authFetch("/api/operators/transfer-bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId: booking.bookingId, ...payload }),
    });
    const result = await response.json();
    setBusy("");
    if (!result.success) {
      setError(result.error || "Action failed");
      return;
    }
    await load();
  };

  const decline = (booking: VisitorBooking) => {
    const reason = window.prompt("Why can't you do this trip? (the Travel With Hawkins team will arrange another partner)");
    if (reason === null) return;
    void respond(booking, { action: "decline", reason });
  };

  if (!loaded) return null;
  const waiting = bookings.filter((booking) => booking.partnerStatus === "pending" && !booking.refunded).length;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Visitor transfers</h2>
        {waiting > 0 && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">{waiting} waiting for you</span>}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Paid airport pickups and tourist trips. Accept each one by choosing the driver and vehicle — the visitor is emailed their details straight away.
      </p>

      {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {bookings.length === 0 && <p className="mt-4 text-sm text-slate-500">No visitor bookings yet.</p>}

      <div className="mt-4 space-y-3">
        {bookings.map((booking) => {
          const status = STATUS[booking.partnerStatus ?? "pending"];
          const current = pick(booking);
          const editable = canManage && !booking.refunded && (booking.partnerStatus === "pending" || booking.partnerStatus === "accepted");
          return (
            <div key={booking.bookingId} className="rounded-2xl border border-slate-100 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{booking.trip}</p>
                  <p className="text-sm text-slate-700">
                    {malawiTime(booking.pickupAt)}
                    {booking.flightNumber ? ` · Flight ${booking.flightNumber}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    {booking.bookingId} · {booking.name}
                    {booking.country ? ` (${booking.country})` : ""} · {booking.passengers ?? 1} passenger(s){booking.bags !== null ? ` · ${booking.bags} bags` : ""}
                  </p>
                  {booking.details && <p className="text-xs text-slate-500">{booking.details}</p>}
                  {booking.notes && <p className="text-xs text-slate-500">Note: {booking.notes}</p>}
                  <p className="mt-1 text-xs text-slate-600">
                    Paid {formatMwk(booking.price)} · your share {formatMwk(booking.yourShare)}
                  </p>
                  {booking.partnerStatus === "accepted" && (
                    <p className="text-xs text-slate-600">
                      Contact: {booking.phone}
                      {booking.email ? ` · ${booking.email}` : ""}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${booking.refunded ? "bg-gray-100 text-gray-700" : status.tone}`}>
                    {booking.refunded ? "Refunded" : status.label}
                  </span>
                  {booking.partnerStatus === "pending" && booking.respondBy && (
                    <p className="mt-1 text-xs font-semibold text-amber-800">Accept by {malawiTime(booking.respondBy)}</p>
                  )}
                </div>
              </div>

              {editable && (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="text-xs font-semibold text-slate-600">
                    Driver
                    <select
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
                      value={current.driverId}
                      onChange={(e) => setChoice({ ...choice, [booking.bookingId]: { ...current, driverId: e.target.value } })}
                    >
                      <option value="">{drivers.length ? "Choose a driver" : "No verified drivers yet"}</option>
                      {drivers.map((driver) => (
                        <option key={driver.id} value={driver.id}>
                          {driver.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    Vehicle
                    <select
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
                      value={current.vehicleId}
                      onChange={(e) => setChoice({ ...choice, [booking.bookingId]: { ...current, vehicleId: e.target.value } })}
                    >
                      <option value="">Choose a vehicle</option>
                      {vehicles.map((vehicle) => (
                        <option key={vehicle.id} value={vehicle.id}>
                          {vehicle.name} ({vehicle.registration})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    onClick={() => respond(booking, { action: "accept", ...current })}
                    disabled={busy === booking.bookingId || !current.driverId || !current.vehicleId}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy-midnight disabled:cursor-not-allowed disabled:opacity-60 px-4 py-2 text-sm disabled:opacity-50"
                  >
                    {booking.partnerStatus === "accepted" ? "Update driver" : "Accept"}
                  </button>
                  <button onClick={() => decline(booking)} disabled={busy === booking.bookingId} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 px-4 py-2 text-sm">
                    Decline
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
