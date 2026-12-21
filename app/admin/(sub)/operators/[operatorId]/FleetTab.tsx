"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { Card, Notice, Pill } from "@/app/operator/_components/portal/ui";
import OperatorMediaReview from "../OperatorMediaReview";

type Vehicle = { id: string; service_type: string; registration_number: string; make: string | null; model: string | null; capacity: number | null; status: string; display_name: string | null; features: string[] | null };
type Driver = { id: string; full_name: string; phone: string | null; license_number: string | null; status: string };

const SERVICE = { intercity: "Bus", taxi: "Airport & taxi", car_hire: "Car hire" } as Record<string, string>;
const VEHICLE_ACTIONS: Record<string, { status: string; label: string; danger?: boolean }[]> = {
  pending: [{ status: "active", label: "Approve" }, { status: "suspended", label: "Refuse", danger: true }],
  active: [{ status: "maintenance", label: "Maintenance" }, { status: "suspended", label: "Suspend", danger: true }],
  maintenance: [{ status: "active", label: "Back on trips" }, { status: "suspended", label: "Suspend", danger: true }],
  expired_documents: [{ status: "active", label: "Documents renewed" }],
  suspended: [{ status: "active", label: "Reinstate" }],
  retired: [],
};
const DRIVER_ACTIONS: Record<string, { status: string; label: string; danger?: boolean }[]> = {
  pending: [{ status: "verified", label: "Verify" }, { status: "suspended", label: "Refuse", danger: true }],
  verified: [{ status: "suspended", label: "Suspend", danger: true }],
  inactive: [{ status: "verified", label: "Verify" }],
  expired_licence: [{ status: "verified", label: "Licence renewed" }],
  suspended: [{ status: "verified", label: "Reinstate" }],
};

function tone(status: string): "green" | "orange" | "red" | "grey" | "blue" {
  if (status === "active" || status === "verified") return "green";
  if (status === "pending") return "orange";
  if (status === "suspended" || status === "expired_documents" || status === "expired_licence") return "red";
  return "grey";
}

const actionClass = (danger?: boolean) =>
  `min-h-9 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50 ${danger ? "border-red-200 bg-white text-red-700 hover:bg-red-50" : "border-slate-300 bg-white text-navy hover:border-navy/40"}`;

/** Admin: an operator's buses and drivers, with approve/suspend, and their photos and logo. */
export default function FleetTab({ operatorId }: { operatorId: string }) {
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const result = await (await authFetch(`/api/admin/operators/fleet?operatorId=${operatorId}`)).json().catch(() => ({}));
    if (result.success) {
      setVehicles(result.vehicles);
      setDrivers(result.drivers);
    } else setError(result.error || "Couldn't load buses and drivers");
  }, [operatorId]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const change = async (entityType: "vehicle" | "driver", entityId: string, status: string) => {
    setBusy(entityId);
    setError("");
    try {
      const response = await authFetch("/api/admin/operators/fleet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, entityId, status }),
      });
      const result = await response.json().catch(() => ({}));
      if (!result.success) setError(result.error || "Couldn't save the change");
      await load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {error && <Notice tone="error">{error}</Notice>}
      <Card title="Vehicles">
        {vehicles === null ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : vehicles.length === 0 ? (
          <p className="text-sm text-slate-600">No vehicles added yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {vehicles.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {v.registration_number}
                    {v.display_name ? ` · ${v.display_name}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    {[SERVICE[v.service_type] ?? v.service_type, [v.make, v.model].filter(Boolean).join(" "), v.capacity ? `${v.capacity} seats` : null, (v.features ?? []).join(", ")].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={tone(v.status)}>{v.status.replace(/_/g, " ")}</Pill>
                  {(VEHICLE_ACTIONS[v.status] ?? []).map((a) => (
                    <button key={a.status} type="button" disabled={busy !== null} onClick={() => void change("vehicle", v.id, a.status)} className={actionClass(a.danger)}>
                      {busy === v.id ? "Saving…" : a.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {vehicles && vehicles.length > 0 && (
        <Card>
          <OperatorMediaReview operatorId={operatorId} vehicles={vehicles} />
        </Card>
      )}

      <Card title="Drivers">
        {drivers.length === 0 ? (
          <p className="text-sm text-slate-600">No drivers added yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {drivers.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{d.full_name}</p>
                  <p className="text-xs text-slate-500">{[d.phone, d.license_number ? `Licence ${d.license_number}` : null].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={tone(d.status)}>{d.status.replace(/_/g, " ")}</Pill>
                  {(DRIVER_ACTIONS[d.status] ?? []).map((a) => (
                    <button key={a.status} type="button" disabled={busy !== null} onClick={() => void change("driver", d.id, a.status)} className={actionClass(a.danger)}>
                      {busy === d.id ? "Saving…" : a.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
