"use client";

import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/auth";
import { daysUntilExpiry, malawiToday } from "@/lib/documentExpiry";

type OperatorDocument = {
  id: string;
  subject_type: string;
  subject_id: string;
  document_type: string;
  status: string;
  expires_at: string | null;
  rejection_reason: string | null;
  created_at: string;
};

// D6: show the real expiry date and a countdown, not just the status word.
function describeExpiry(expiresAt: string | null): { text: string; tone: string } | null {
  if (!expiresAt) return null;
  const days = daysUntilExpiry(expiresAt);
  const date = expiresAt.slice(0, 10);
  if (days === null) return null;
  if (days < 0) return { text: `Expired on ${date}`, tone: "text-red-600" };
  if (days === 0) return { text: `Expires today (${date})`, tone: "text-red-600" };
  if (days <= 30) return { text: `Expires ${date} · in ${days} day${days === 1 ? "" : "s"}`, tone: "text-orange-600" };
  return { text: `Expires ${date}`, tone: "text-slate-500" };
}

type SubjectOption = { subjectType: string; subjectId: string; label: string };

const DOCUMENT_TYPES = [
  { value: "business_registration", label: "Business registration" },
  { value: "insurance", label: "Insurance certificate" },
  { value: "tax_clearance", label: "Tax clearance" },
  { value: "vehicle_registration", label: "Vehicle registration" },
  { value: "roadworthiness", label: "Roadworthiness certificate" },
  { value: "drivers_license", label: "Driver's license" },
  { value: "police_clearance", label: "Police clearance" },
  { value: "other", label: "Other" },
];

const STATUS_TONE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800",
  verified: "bg-green-50 text-green-800",
  rejected: "bg-red-50 text-red-800",
  expiring: "bg-orange-50 text-orange-800",
  expired: "bg-red-50 text-red-800",
  replaced: "bg-gray-100 text-gray-700",
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function DocumentsPanel({ operatorId }: { operatorId: string }) {
  const [documents, setDocuments] = useState<OperatorDocument[]>([]);
  const [subjectOptions, setSubjectOptions] = useState<SubjectOption[]>([{ subjectType: "operator", subjectId: operatorId, label: "Business (operator-level)" }]);
  const [selectedSubjectIndex, setSelectedSubjectIndex] = useState(0);
  const [documentType, setDocumentType] = useState(DOCUMENT_TYPES[0].value);
  const [expiresAt, setExpiresAt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    const [documentsRes, vehiclesRes, driversRes] = await Promise.all([
      authFetch("/api/operators/documents"),
      authFetch("/api/operators/vehicles"),
      authFetch("/api/operators/drivers"),
    ]);
    const [documentsResult, vehiclesResult, driversResult] = await Promise.all([documentsRes.json(), vehiclesRes.json(), driversRes.json()]);

    if (documentsResult.success) setDocuments(documentsResult.documents);

    const vehicleOptions: SubjectOption[] = vehiclesResult.success
      ? vehiclesResult.vehicles.map((v: { id: string; registration_number: string }) => ({
          subjectType: "vehicle",
          subjectId: v.id,
          label: `Vehicle: ${v.registration_number}`,
        }))
      : [];
    const driverOptions: SubjectOption[] = driversResult.success
      ? driversResult.drivers.map((d: { id: string; full_name: string }) => ({ subjectType: "driver", subjectId: d.id, label: `Driver: ${d.full_name}` }))
      : [];

    setSubjectOptions([{ subjectType: "operator", subjectId: operatorId, label: "Business (operator-level)" }, ...vehicleOptions, ...driverOptions]);
    setLoaded(true);
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const documentsBySubject = useMemo(() => {
    const labelFor = (subjectType: string, subjectId: string) =>
      subjectOptions.find((option) => option.subjectType === subjectType && option.subjectId === subjectId)?.label ?? subjectType;
    return documents.map((doc) => ({ ...doc, subjectLabel: labelFor(doc.subject_type, doc.subject_id) }));
  }, [documents, subjectOptions]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const subject = subjectOptions[selectedSubjectIndex];
    if (!subject) return;

    setError("");
    setUploading(true);

    try {
      const base64 = await readFileAsDataUrl(file);
      const response = await authFetch("/api/operators/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectType: subject.subjectType,
          subjectId: subject.subjectId,
          documentType,
          file: base64,
          expiresAt: expiresAt || undefined,
        }),
      });
      const result = await response.json();

      if (!result.success) {
        setError(result.error || "Upload failed");
        return;
      }

      setExpiresAt("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 className="text-base font-semibold text-slate-900">Documents</h2>
      <p className="mt-1 text-sm text-slate-600">Upload paperwork for your business, a vehicle, or a driver.</p>

      {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-center">
        <select
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 w-full sm:w-auto"
          value={selectedSubjectIndex}
          onChange={(e) => setSelectedSubjectIndex(Number(e.target.value))}
        >
          {subjectOptions.map((option, index) => (
            <option key={`${option.subjectType}-${option.subjectId}`} value={index}>
              {option.label}
            </option>
          ))}
        </select>
        <select className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 w-full sm:w-auto" value={documentType} onChange={(e) => setDocumentType(e.target.value)}>
          {DOCUMENT_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
        <label className="flex w-full flex-col text-xs text-slate-500 sm:w-auto">
          Expiry date (leave empty if it never expires)
          <input
            type="date"
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15 mt-1"
            min={malawiToday()}
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />
        </label>
        <label className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy transition hover:border-navy/40 disabled:cursor-not-allowed disabled:opacity-60 w-full cursor-pointer text-center sm:w-auto">
          {uploading ? "Uploading…" : "Choose file"}
          <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={handleFileChange} disabled={uploading} />
        </label>
      </div>

      <div className="mt-6 space-y-2">
        {!loaded && <p className="text-sm text-slate-500">Loading documents…</p>}
        {loaded && documentsBySubject.length === 0 && <p className="text-sm text-slate-500">No documents uploaded yet.</p>}
        {documentsBySubject.map((doc) => (
          <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 px-4 py-3">
            <div>
              <p className="text-sm font-semibold capitalize text-slate-900">{doc.document_type.replace(/_/g, " ")}</p>
              <p className="text-xs text-slate-500">{doc.subjectLabel}</p>
              {(() => {
                const expiry = describeExpiry(doc.expires_at);
                return expiry && doc.status !== "replaced" ? <p className={`mt-0.5 text-xs ${expiry.tone}`}>{expiry.text}</p> : null;
              })()}
              {doc.status === "rejected" && doc.rejection_reason && <p className="mt-0.5 text-xs text-red-600">{doc.rejection_reason}</p>}
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${STATUS_TONE[doc.status] ?? "bg-gray-100 text-gray-700"}`}>
              {doc.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
