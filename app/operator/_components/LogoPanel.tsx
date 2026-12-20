"use client";

import { ChangeEvent, useState } from "react";
import { authFetch } from "@/lib/auth";

export type OperatorLogo = {
  status: string;
  url: string | null;
  pendingUrl: string | null;
  rejectionReason: string | null;
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Company logo shown to travellers next to your buses. Only the owner can
// upload; a new logo shows publicly once Travel with Hawkins approves it.
export default function LogoPanel({ initialLogo, isOwner }: { initialLogo: OperatorLogo; isOwner: boolean }) {
  const [logo, setLogo] = useState(initialLogo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = async () => {
    const response = await authFetch("/api/operators/me");
    const result = await response.json();
    if (result.success && result.operator?.logo) setLogo(result.operator.logo);
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const response = await authFetch("/api/operators/logo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: await readFileAsDataUrl(file) }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Upload failed");
        return;
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 className="text-base font-semibold text-slate-900">Company logo</h2>
      <p className="mt-1 text-sm text-slate-600">Travellers see your logo next to your buses when they choose a trip.</p>
      {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-6">
        <div className="text-center">
          {logo.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
            <img src={logo.url} alt="Current logo" className="h-20 w-20 rounded-xl border border-slate-200 object-contain" />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">No logo</div>
          )}
          <p className="mt-1 text-xs text-slate-500">Live</p>
        </div>

        {logo.pendingUrl && (
          <div className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket */}
            <img src={logo.pendingUrl} alt="Logo waiting for approval" className="h-20 w-20 rounded-xl border border-amber-300 object-contain" />
            <p className="mt-1 text-xs font-semibold text-amber-700">Waiting for approval</p>
          </div>
        )}

        {isOwner ? (
          <label className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer">
            {busy ? "Uploading…" : logo.url || logo.pendingUrl ? "Upload new logo" : "Upload logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={upload} disabled={busy} />
          </label>
        ) : (
          <p className="text-xs text-slate-500">Only the owner can change the logo.</p>
        )}
      </div>

      {logo.status === "rejected" && logo.rejectionReason && (
        <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">Last logo upload was not approved: {logo.rejectionReason}</p>
      )}
    </div>
  );
}
