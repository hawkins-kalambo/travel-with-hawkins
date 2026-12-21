"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { Card, inputClass, Notice, Pill } from "@/app/operator/_components/portal/ui";

type Doc = {
  id: string;
  documentType: string;
  subjectType: string | null;
  status: string;
  expiresAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  signedUrl: string | null;
};

function tone(status: string): "green" | "orange" | "red" | "grey" {
  if (status === "verified") return "green";
  if (status === "pending" || status === "expiring") return "orange";
  if (status === "rejected" || status === "expired") return "red";
  return "grey";
}

function date(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Blantyre" }) : "";
}

/** Admin: an operator's documents, newest first; accept or refuse with a reason the operator sees. */
export default function DocumentsTab({ operatorId }: { operatorId: string }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [refusing, setRefusing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const result = await (await authFetch(`/api/admin/operators/documents?operatorId=${operatorId}`)).json().catch(() => ({}));
    if (result.success) setDocs(result.documents);
    else setError(result.error || "Couldn't load documents");
  }, [operatorId]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const decide = async (documentId: string, status: "verified" | "rejected") => {
    setBusy(documentId);
    setError("");
    try {
      const response = await authFetch("/api/admin/operators/documents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId, status, rejectionReason: status === "rejected" ? reason : undefined }),
      });
      const result = await response.json().catch(() => ({}));
      if (!result.success) {
        setError(result.error || "Couldn't save");
        return;
      }
      setRefusing(null);
      setReason("");
      await load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Documents">
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
      {docs === null ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : docs.length === 0 ? (
        <p className="text-sm text-slate-600">No documents uploaded yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {docs.map((d) => (
            <li key={d.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold capitalize text-slate-900">{d.documentType.replace(/_/g, " ")}</p>
                  <p className="text-xs text-slate-500">
                    Uploaded {date(d.createdAt)}
                    {d.expiresAt ? ` · expires ${date(d.expiresAt)}` : ""}
                    {d.subjectType && d.subjectType !== "operator" ? ` · for a ${d.subjectType}` : ""}
                  </p>
                  {d.status === "rejected" && d.rejectionReason && <p className="mt-1 text-xs text-red-700">Refused: {d.rejectionReason}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={tone(d.status)}>{d.status}</Pill>
                  {d.signedUrl && (
                    <a href={d.signedUrl} target="_blank" rel="noreferrer" className="min-h-9 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-navy hover:border-navy/40">
                      Open
                    </a>
                  )}
                  {(d.status === "pending" || d.status === "expiring") && (
                    <>
                      <button type="button" disabled={busy !== null} onClick={() => void decide(d.id, "verified")} className="min-h-9 rounded-lg bg-navy px-3 text-sm font-semibold text-white disabled:opacity-50">
                        {busy === d.id ? "Saving…" : "Accept"}
                      </button>
                      <button type="button" disabled={busy !== null} onClick={() => { setRefusing(d.id); setReason(""); }} className="min-h-9 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-700 disabled:opacity-50">
                        Refuse
                      </button>
                    </>
                  )}
                </div>
              </div>
              {refusing === d.id && (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <div className="min-w-[220px] flex-1">
                    <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor={`reason-${d.id}`}>Why? The operator sees this.</label>
                    <input id={`reason-${d.id}`} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The photo is too blurry to read the expiry date" />
                  </div>
                  <button type="button" disabled={busy !== null || reason.trim().length < 5} onClick={() => void decide(d.id, "rejected")} className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
                    Refuse document
                  </button>
                  <button type="button" onClick={() => setRefusing(null)} className="min-h-11 px-2 text-sm font-semibold text-slate-600">Cancel</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
