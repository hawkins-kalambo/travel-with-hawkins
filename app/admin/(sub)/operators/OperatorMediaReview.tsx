"use client";

import { ChangeEvent, useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";

type Logo = { status: string; url: string | null; pendingUrl: string | null; rejectionReason: string | null };
type Photo = { id: string; vehicleId: string; status: string; rejectionReason: string | null; url: string | null };

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Admin review of an operator's logo and bus photos: approve/reject what
// the operator uploaded, or upload/replace the logo directly (live at once).
export default function OperatorMediaReview({
  operatorId,
  vehicles,
}: {
  operatorId: string;
  vehicles: { id: string; registration_number: string; display_name?: string | null }[];
}) {
  const [logo, setLogo] = useState<Logo | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await authFetch(`/api/admin/operators/media?operatorId=${operatorId}`);
    const result = await response.json();
    if (!result.success) {
      setError(result.error || "Failed to load logo and photos");
      return;
    }
    setLogo(result.logo);
    setPhotos(result.photos);
  }, [operatorId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const decide = async (body: Record<string, unknown>, reasonKey: string) => {
    setError("");
    const reason = rejectReasons[reasonKey]?.trim() ?? "";
    if (body.decision === "reject" && reason.length < 5) {
      setError("Type a rejection reason (at least 5 characters) first — the operator will see it.");
      return;
    }
    setBusy(true);
    try {
      const response = await authFetch("/api/admin/operators/media", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, reason }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Action failed");
        return;
      }
      setRejectReasons((current) => ({ ...current, [reasonKey]: "" }));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const uploadLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const response = await authFetch("/api/admin/operators/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operatorId, file: await readFileAsDataUrl(file) }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Upload failed");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  const vehicleLabel = (vehicleId: string) => {
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return "Vehicle";
    return vehicle.display_name ? `${vehicle.registration_number} · ${vehicle.display_name}` : vehicle.registration_number;
  };

  // A plain render helper (not a component) so React doesn't remount it.
  const renderReviewButtons = ({ onApprove, onReject, reasonKey }: { onApprove: () => void; onReject: () => void; reasonKey: string }) => (
    <div className="mt-1 space-y-1">
      <input
        className="w-full rounded border border-gray-200 px-2 py-1 text-[11px]"
        placeholder="Reason if rejecting"
        value={rejectReasons[reasonKey] ?? ""}
        onChange={(e) => setRejectReasons((current) => ({ ...current, [reasonKey]: e.target.value }))}
      />
      <div className="flex gap-1">
        <button onClick={onApprove} disabled={busy} className="btn-secondary px-2 py-0.5 text-[11px]">
          Approve
        </button>
        <button onClick={onReject} disabled={busy} className="btn-secondary px-2 py-0.5 text-[11px] text-red-700">
          Reject
        </button>
      </div>
    </div>
  );

  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold text-gray-700">Logo and bus photos</h4>
      {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      <div className="mt-2 flex flex-wrap items-start gap-6">
        <div className="text-center">
          {logo?.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
            <img src={logo.url} alt="Live logo" className="h-16 w-16 rounded-lg border object-contain" />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed text-[10px] text-gray-400">No logo</div>
          )}
          <p className="text-[10px] text-gray-500">Live</p>
        </div>

        {logo?.pendingUrl && (
          <div className="w-40 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket */}
            <img src={logo.pendingUrl} alt="Logo waiting for approval" className="mx-auto h-16 w-16 rounded-lg border border-amber-300 object-contain" />
            <p className="text-[10px] font-semibold text-amber-700">Waiting for approval</p>
            {renderReviewButtons({
              reasonKey: "logo",
              onApprove: () => void decide({ kind: "logo", operatorId, decision: "approve" }, "logo"),
              onReject: () => void decide({ kind: "logo", operatorId, decision: "reject" }, "logo"),
            })}
          </div>
        )}

        <label className="btn-secondary cursor-pointer px-3 py-1 text-xs">
          {busy ? "Working…" : logo?.url ? "Replace logo" : "Upload logo"}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={uploadLogo} disabled={busy} />
        </label>
      </div>

      {photos.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-4">
          {photos.map((photo) => (
            <div key={photo.id} className="w-36">
              {photo.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
                <img src={photo.url} alt="Bus photo" className="h-24 w-36 rounded-lg object-cover" />
              ) : (
                <div className="h-24 w-36 rounded-lg bg-gray-200" />
              )}
              <p className="mt-1 truncate text-[11px] text-gray-600">{vehicleLabel(photo.vehicleId)}</p>
              <p className="text-[10px] font-semibold capitalize text-gray-500">{photo.status}</p>
              {photo.status === "rejected" && photo.rejectionReason && <p className="text-[10px] text-red-600">{photo.rejectionReason}</p>}
              {photo.status === "pending" &&
                renderReviewButtons({
                  reasonKey: photo.id,
                  onApprove: () => void decide({ kind: "photo", id: photo.id, decision: "approve" }, photo.id),
                  onReject: () => void decide({ kind: "photo", id: photo.id, decision: "reject" }, photo.id),
                })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
