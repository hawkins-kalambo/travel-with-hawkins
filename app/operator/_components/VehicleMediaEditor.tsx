"use client";

import { ChangeEvent, useState } from "react";
import { authFetch } from "@/lib/auth";
import { MAX_VEHICLE_PHOTOS, VEHICLE_FEATURES } from "@/lib/vehicleFeatures";

export type VehiclePhoto = { id: string; status: string; rejectionReason: string | null; url: string | null };

export type VehicleMedia = {
  id: string;
  display_name: string | null;
  features: string[] | null;
  capacity: number | null;
  photos?: VehiclePhoto[];
};

const PHOTO_TONE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800",
  approved: "bg-green-50 text-green-800",
  rejected: "bg-red-50 text-red-800",
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Bus name/type, seats, features and 1-3 photos that travellers see when
// choosing a bus. Photos stay "pending" until an admin approves them.
export default function VehicleMediaEditor({ vehicle, onChanged }: { vehicle: VehicleMedia; onChanged: () => Promise<void> | void }) {
  const [name, setName] = useState(vehicle.display_name ?? "");
  const [seats, setSeats] = useState(vehicle.capacity ? String(vehicle.capacity) : "");
  const [features, setFeatures] = useState<string[]>(vehicle.features ?? []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const photos = vehicle.photos ?? [];
  const activePhotoCount = photos.filter((photo) => photo.status !== "rejected").length;

  const saveDetails = async () => {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await authFetch(`/api/operators/vehicles/${vehicle.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: name,
          features,
          ...(seats ? { capacity: Number(seats) } : {}),
        }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Failed to save");
        return;
      }
      setMessage("Saved");
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const uploadPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await authFetch(`/api/operators/vehicles/${vehicle.id}/photos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: await readFileAsDataUrl(file) }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Upload failed");
        return;
      }
      setMessage("Photo uploaded — waiting for admin approval");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const removePhoto = async (photoId: string) => {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await authFetch(`/api/operators/vehicles/${vehicle.id}/photos?photoId=${photoId}`, { method: "DELETE" });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Failed to remove photo");
        return;
      }
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 w-full rounded-xl bg-slate-50 p-3">
      {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {message && <p className="mb-2 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700">{message}</p>}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="text-xs text-slate-500">
          Bus name / type (shown to travellers)
          <input className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1" maxLength={60} placeholder="e.g. Coaster 30-seater" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="text-xs text-slate-500">
          Seats
          <input className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1" type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} />
        </label>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        {VEHICLE_FEATURES.map((feature) => {
          const checked = features.includes(feature.key);
          return (
            <label
              key={feature.key}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold ${checked ? "border-primary-600 bg-primary-50 text-primary-800" : "border-slate-200 text-slate-600"}`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={checked}
                onChange={() => setFeatures(checked ? features.filter((key) => key !== feature.key) : [...features, feature.key])}
              />
              {feature.label}
            </label>
          );
        })}
      </div>

      <button onClick={() => void saveDetails()} disabled={busy} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 mt-3 px-3 py-1.5 text-xs disabled:opacity-50">
        Save details
      </button>

      <div className="mt-4">
        <p className="text-xs font-semibold text-slate-600">
          Photos ({activePhotoCount}/{MAX_VEHICLE_PHOTOS}) — shown to travellers once approved
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          {photos.map((photo) => (
            <div key={photo.id} className="w-28">
              {photo.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
                <img src={photo.url} alt="Bus photo" className="h-20 w-28 rounded-lg object-cover" />
              ) : (
                <div className="h-20 w-28 rounded-lg bg-slate-200" />
              )}
              <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${PHOTO_TONE[photo.status] ?? ""}`}>
                {photo.status}
              </span>
              {photo.status === "rejected" && photo.rejectionReason && <p className="text-[10px] text-red-600">{photo.rejectionReason}</p>}
              <button onClick={() => void removePhoto(photo.id)} disabled={busy} className="block text-[10px] font-semibold text-red-600 hover:underline">
                Remove
              </button>
            </div>
          ))}
          {activePhotoCount < MAX_VEHICLE_PHOTOS && (
            <label className="flex h-20 w-28 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-xs font-semibold text-slate-500">
              {busy ? "Uploading…" : "+ Add photo"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={uploadPhoto} disabled={busy} />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
