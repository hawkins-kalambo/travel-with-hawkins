"use client";

import { FormEvent, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { AIRPORTS, TOURIST_DESTINATIONS, TOWNS, TRIP_KINDS, type TripKind, type VisitorPlace } from "@/lib/visitorPlaces";

type ServiceApproval = {
  id: string;
  service_type: string;
  status: string;
  notes: string | null;
};

type TaxiFare = {
  id: string;
  origin_label: string;
  destination_label: string;
  fare: number;
  status: string;
  trip_kind?: TripKind | null;
  vehicle_id?: string | null;
  max_passengers?: number | null;
  max_bags?: number | null;
  travel_minutes?: number | null;
  description?: string | null;
};

type TransferVehicle = { id: string; registrationNumber: string; name: string; capacity: number | null };

const APPROVAL_STATUS_COPY: Record<string, { label: string; tone: string; message: string }> = {
  pending: { label: "Pending review", tone: "bg-amber-50 text-amber-800", message: "We're reviewing your request to offer taxi & transfer service." },
  approved: { label: "Approved", tone: "bg-green-50 text-green-800", message: "Add the trips you offer and their prices below." },
  rejected: { label: "Not approved", tone: "bg-red-50 text-red-800", message: "Your request to offer taxi & transfer service wasn't approved." },
  suspended: { label: "Suspended", tone: "bg-red-50 text-red-800", message: "Your taxi & transfer service is currently suspended." },
};

const OTHER = "__other__";
const KIND_LABEL = Object.fromEntries(TRIP_KINDS.map((kind) => [kind.value, kind.label])) as Record<TripKind, string>;

const EMPTY_FORM = {
  tripKind: "airport_pickup" as TripKind,
  originCode: "LLW",
  originLabel: "",
  destinationCode: "",
  destinationLabel: "",
  fare: "",
  vehicleId: "",
  maxPassengers: "",
  maxBags: "",
  travelMinutes: "",
  description: "",
};

// One end of a trip: a fixed place, or "Other" with free text (hotel, lodge…).
function PlacePicker({
  label,
  code,
  text,
  options,
  allowOther,
  onChange,
}: {
  label: string;
  code: string;
  text: string;
  options: { group: string; places: VisitorPlace[] }[];
  allowOther: boolean;
  onChange: (code: string, text: string) => void;
}) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      <select className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1" value={code} required onChange={(e) => onChange(e.target.value, e.target.value === OTHER ? text : "")}>
        <option value="" disabled>
          Choose…
        </option>
        {options.map((group) => (
          <optgroup key={group.group} label={group.group}>
            {group.places.map((place) => (
              <option key={place.code} value={place.code}>
                {place.label}
              </option>
            ))}
          </optgroup>
        ))}
        {allowOther && <option value={OTHER}>Other (hotel, lodge, area…)</option>}
      </select>
      {code === OTHER && (
        <input
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-2"
          placeholder="e.g. Sunbird Capital Hotel, Area 3"
          required
          maxLength={120}
          value={text}
          onChange={(e) => onChange(OTHER, e.target.value)}
        />
      )}
    </label>
  );
}

export default function TaxiPanel() {
  const [approval, setApproval] = useState<ServiceApproval | null>(null);
  const [fares, setFares] = useState<TaxiFare[]>([]);
  const [vehicles, setVehicles] = useState<TransferVehicle[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const approvalsRes = await authFetch("/api/operators/service-approvals");
    const approvalsResult = await approvalsRes.json();
    const taxiApproval: ServiceApproval | undefined = approvalsResult.success
      ? approvalsResult.serviceApprovals.find((a: ServiceApproval) => a.service_type === "taxi")
      : undefined;
    setApproval(taxiApproval ?? null);

    if (taxiApproval?.status === "approved") {
      const faresRes = await authFetch("/api/operators/taxi-fares");
      const faresResult = await faresRes.json();
      if (faresResult.success) {
        setFares(faresResult.taxiFares);
        setVehicles(faresResult.vehicles ?? []);
      }
    }
    setLoaded(true);
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const requestTaxiService = async () => {
    setError("");
    const response = await authFetch("/api/operators/service-approvals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceType: "taxi" }),
    });
    const result = await response.json();
    if (!result.success) {
      setError(result.error || "Failed to request taxi service");
      return;
    }
    await load();
  };

  // Which places each end may be, by trip kind.
  const townsAndDestinations = [
    { group: "Towns & cities", places: TOWNS },
    { group: "Tourist places", places: TOURIST_DESTINATIONS },
  ];
  const airportOnly = [{ group: "Airports", places: AIRPORTS }];
  const everything = [...airportOnly, ...townsAndDestinations];
  const originOptions = form.tripKind === "airport_pickup" ? airportOnly : form.tripKind === "airport_dropoff" ? townsAndDestinations : everything;
  const destinationOptions = form.tripKind === "airport_dropoff" ? airportOnly : form.tripKind === "airport_pickup" ? townsAndDestinations : everything;
  const isLocal = form.tripKind === "city";

  const changeKind = (tripKind: TripKind) =>
    setForm({
      ...form,
      tripKind,
      originCode: tripKind === "airport_pickup" ? "LLW" : "",
      originLabel: "",
      destinationCode: tripKind === "airport_dropoff" ? "LLW" : "",
      destinationLabel: "",
    });

  const chooseVehicle = (vehicleId: string) => {
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    setForm({ ...form, vehicleId, maxPassengers: form.maxPassengers || (vehicle?.capacity ? String(vehicle.capacity) : "") });
  };

  const addFare = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    const response = await authFetch("/api/operators/taxi-fares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tripKind: form.tripKind,
        originCode: form.originCode === OTHER ? undefined : form.originCode,
        originLabel: form.originCode === OTHER ? form.originLabel : undefined,
        destinationCode: form.destinationCode === OTHER ? undefined : form.destinationCode,
        destinationLabel: form.destinationCode === OTHER ? form.destinationLabel : undefined,
        fare: Number(form.fare),
        vehicleId: form.vehicleId || undefined,
        maxPassengers: form.maxPassengers || undefined,
        maxBags: form.maxBags || undefined,
        travelMinutes: form.travelMinutes || undefined,
        description: form.description || undefined,
      }),
    });
    const result = await response.json();
    setSaving(false);
    if (!result.success) {
      setError(result.error || "Failed to add trip");
      return;
    }
    setForm({ ...EMPTY_FORM, tripKind: form.tripKind, originCode: form.tripKind === "airport_pickup" ? form.originCode : "" });
    await load();
  };

  const patchFare = async (fare: TaxiFare, payload: Record<string, unknown>) => {
    setError("");
    const response = await authFetch(`/api/operators/taxi-fares/${fare.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!result.success) {
      setError(result.error || "Action failed");
      return;
    }
    await load();
  };

  const changePrice = (fare: TaxiFare) => {
    const value = window.prompt(`New price in MWK for ${fare.origin_label} → ${fare.destination_label}`, String(fare.fare));
    if (value === null) return;
    const price = Number(value.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(price) || price <= 0) {
      setError("Enter a price in MWK");
      return;
    }
    void patchFare(fare, { fare: price });
  };

  const removeFare = async (fareId: string) => {
    if (!window.confirm("Remove this trip? Travellers will no longer see it.")) return;
    setError("");
    const response = await authFetch(`/api/operators/taxi-fares/${fareId}`, { method: "DELETE" });
    const result = await response.json();
    if (!result.success) {
      setError(result.error || "Action failed");
      return;
    }
    await load();
  };

  if (!loaded) return null;

  const vehicleName = (id?: string | null) => vehicles.find((vehicle) => vehicle.id === id)?.name;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 className="text-base font-semibold text-slate-900">Taxi, airport pickups &amp; tourist trips</h2>
      <p className="mt-1 text-sm text-slate-600">
        Offer airport pickups (Lilongwe &amp; Blantyre), trips to tourist places like Cape Maclear or Liwonde, and local taxi trips. Visitors book and pay online;
        Travel With Hawkins keeps an agreed commission.
      </p>

      {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {!approval && (
        <div className="mt-3">
          <p className="text-sm text-slate-600">You haven&apos;t applied to offer this service yet.</p>
          <button onClick={requestTaxiService} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy-midnight disabled:cursor-not-allowed disabled:opacity-60 mt-3">
            Request taxi &amp; transfer service
          </button>
        </div>
      )}

      {approval && approval.status !== "approved" && (
        <div className="mt-3">
          <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${APPROVAL_STATUS_COPY[approval.status]?.tone ?? "bg-gray-100 text-gray-700"}`}>
            {APPROVAL_STATUS_COPY[approval.status]?.label ?? approval.status}
          </span>
          <p className="mt-2 text-sm text-slate-600">{APPROVAL_STATUS_COPY[approval.status]?.message}</p>
          {approval.notes && <p className="mt-1 text-sm text-slate-500">{approval.notes}</p>}
        </div>
      )}

      {approval && approval.status === "approved" && (
        <div className="mt-4">
          <form onSubmit={addFare} className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-sm font-bold text-slate-900">Add a trip</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of trip">
              {TRIP_KINDS.map((kind) => (
                <button
                  key={kind.value}
                  type="button"
                  onClick={() => changeKind(kind.value)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${form.tripKind === kind.value ? "bg-navy text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}
                  aria-pressed={form.tripKind === kind.value}
                  title={kind.help}
                >
                  {kind.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <PlacePicker
                label="From"
                code={form.originCode}
                text={form.originLabel}
                options={originOptions}
                allowOther={form.tripKind !== "airport_pickup"}
                onChange={(code, text) => setForm({ ...form, originCode: code, originLabel: text })}
              />
              <PlacePicker
                label="To"
                code={form.destinationCode}
                text={form.destinationLabel}
                options={destinationOptions}
                allowOther={form.tripKind !== "airport_dropoff"}
                onChange={(code, text) => setForm({ ...form, destinationCode: code, destinationLabel: text })}
              />
              <label className="block text-sm font-semibold text-slate-700">
                Price for the whole vehicle (MWK)
                <input
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
                  type="number"
                  min={1}
                  required
                  value={form.fare}
                  onChange={(e) => setForm({ ...form, fare: e.target.value })}
                  placeholder="e.g. 60000"
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Vehicle {isLocal ? "(optional)" : ""}
                <select className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1" value={form.vehicleId} onChange={(e) => chooseVehicle(e.target.value)}>
                  <option value="">{vehicles.length ? "Choose a verified vehicle" : "No verified vehicles yet"}</option>
                  {vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.name} ({vehicle.registrationNumber}){vehicle.capacity ? ` · ${vehicle.capacity} seats` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Passengers (max){!isLocal && " *"}
                <input
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
                  type="number"
                  min={1}
                  max={80}
                  required={!isLocal}
                  value={form.maxPassengers}
                  onChange={(e) => setForm({ ...form, maxPassengers: e.target.value })}
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Bags (max)
                <input
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
                  type="number"
                  min={0}
                  max={200}
                  value={form.maxBags}
                  onChange={(e) => setForm({ ...form, maxBags: e.target.value })}
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Travel time (minutes)
                <input
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
                  type="number"
                  min={5}
                  max={2880}
                  value={form.travelMinutes}
                  onChange={(e) => setForm({ ...form, travelMinutes: e.target.value })}
                  placeholder="e.g. 45"
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700 sm:col-span-2">
                What&apos;s included
                <textarea
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
                  rows={2}
                  maxLength={600}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="e.g. Driver meets you at arrivals with a name sign, waits up to 60 min if the flight is late, bottled water"
                />
              </label>
            </div>
            <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy-midnight disabled:cursor-not-allowed disabled:opacity-60" disabled={saving}>
              {saving ? "Adding…" : "Add trip"}
            </button>
          </form>

          <div className="mt-5 space-y-2">
            {fares.length === 0 && <p className="text-sm text-slate-500">No trips yet.</p>}
            {fares.map((fare) => (
              <div key={fare.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">{KIND_LABEL[fare.trip_kind ?? "city"] ?? "Taxi"}</p>
                  <p className="text-sm font-semibold text-slate-900">
                    {fare.origin_label} → {fare.destination_label}
                  </p>
                  <p className="text-xs text-slate-500">
                    {[
                      formatMwk(fare.fare),
                      fare.max_passengers ? `up to ${fare.max_passengers} passengers` : "",
                      fare.max_bags !== null && fare.max_bags !== undefined ? `${fare.max_bags} bags` : "",
                      fare.travel_minutes ? `about ${fare.travel_minutes} min` : "",
                      vehicleName(fare.vehicle_id) ?? "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {fare.description && <p className="mt-1 text-xs text-slate-500">{fare.description}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${fare.status === "active" ? "bg-green-50 text-green-800" : "bg-gray-100 text-gray-700"}`}>
                    {fare.status}
                  </span>
                  <button onClick={() => changePrice(fare)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 px-3 py-1 text-xs">
                    Change price
                  </button>
                  <button onClick={() => patchFare(fare, { status: fare.status === "active" ? "inactive" : "active" })} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 px-3 py-1 text-xs">
                    {fare.status === "active" ? "Deactivate" : "Activate"}
                  </button>
                  <button onClick={() => removeFare(fare.id)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 px-3 py-1 text-xs">
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
