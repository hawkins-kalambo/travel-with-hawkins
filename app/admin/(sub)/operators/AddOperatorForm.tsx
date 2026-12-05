"use client";

import { useState } from "react";
import { authFetch } from "@/lib/auth";

type Created = { displayName: string; ownerEmail: string; temporaryPassword: string | null };

const EMPTY_FORM = {
  legalName: "",
  displayName: "",
  isIndividual: false,
  ownerFullName: "",
  ownerEmail: "",
  ownerPhone: "",
  ownerPassword: "",
  approveNow: true,
};

// Admin adds a bus company (or individual operator) and its owner login in
// one step. The owner signs in at /operator/login with the email and password.
export default function AddOperatorForm({ onCreated, onClose }: { onCreated: () => void; onClose: () => void }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);

  const set = <K extends keyof typeof EMPTY_FORM>(key: K, value: (typeof EMPTY_FORM)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await authFetch("/api/admin/operators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Could not add the operator");
        return;
      }
      setCreated({
        displayName: form.displayName.trim() || form.legalName.trim(),
        ownerEmail: result.ownerEmail,
        temporaryPassword: result.temporaryPassword,
      });
      setForm(EMPTY_FORM);
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the operator");
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    const loginUrl = typeof window !== "undefined" ? `${window.location.origin}/operator/login` : "/operator/login";
    const message = [
      `Hello, your ${created.displayName} operator account on Travel With Hawkins is ready.`,
      `Sign in: ${loginUrl}`,
      `Email: ${created.ownerEmail}`,
      created.temporaryPassword ? `Temporary password: ${created.temporaryPassword}` : "Password: the one we agreed",
      "Please add your buses, drivers and documents after signing in.",
    ].join("\n");

    return (
      <div className="surface-card mt-4 p-5">
        <p className="font-bold text-green-700">{created.displayName} has been added.</p>
        <p className="mt-1 text-sm text-gray-600">Send these sign-in details to the operator. The password is shown only once.</p>
        <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-gray-50 p-4 text-sm text-gray-800">{message}</pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(message);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Copied" : "Copy message"}
          </button>
          <button type="button" className="btn-secondary" onClick={() => setCreated(null)}>
            Add another
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  const inputClass = "mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm";

  return (
    <form onSubmit={submit} className="surface-card mt-4 space-y-4 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-800">Add an operator</h2>
        <button type="button" onClick={onClose} className="text-sm text-gray-500 underline">
          Cancel
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-gray-700">
          Registered company name *
          <input className={inputClass} required value={form.legalName} onChange={(e) => set("legalName", e.target.value)} placeholder="e.g. Sososo Coaches Ltd" />
        </label>
        <label className="text-sm font-semibold text-gray-700">
          Name travellers see
          <input className={inputClass} value={form.displayName} onChange={(e) => set("displayName", e.target.value)} placeholder="Same as company name if empty" />
        </label>
        <label className="text-sm font-semibold text-gray-700">
          Owner full name *
          <input className={inputClass} required value={form.ownerFullName} onChange={(e) => set("ownerFullName", e.target.value)} />
        </label>
        <label className="text-sm font-semibold text-gray-700">
          Owner phone *
          <input className={inputClass} required type="tel" value={form.ownerPhone} onChange={(e) => set("ownerPhone", e.target.value)} placeholder="e.g. 0991234567" />
        </label>
        <label className="text-sm font-semibold text-gray-700">
          Owner email (used to sign in) *
          <input className={inputClass} required type="email" value={form.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)} />
        </label>
        <label className="text-sm font-semibold text-gray-700">
          Password
          <input
            className={inputClass}
            type="text"
            autoComplete="new-password"
            minLength={8}
            value={form.ownerPassword}
            onChange={(e) => set("ownerPassword", e.target.value)}
            placeholder="Leave empty to create one"
          />
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={form.isIndividual} onChange={(e) => set("isIndividual", e.target.checked)} />
        This is an individual (not a registered company)
      </label>
      <label className="flex items-start gap-2 text-sm text-gray-700">
        <input type="checkbox" className="mt-1" checked={form.approveNow} onChange={(e) => set("approveNow", e.target.checked)} />
        <span>
          Approve now <span className="text-gray-500">(their buses and drivers still need checking before travellers can book them)</span>
        </span>
      </label>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <button type="submit" className="btn-primary" disabled={saving}>
        {saving ? "Adding…" : "Add operator"}
      </button>
    </form>
  );
}
